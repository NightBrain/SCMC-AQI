# shellcheck shell=bash
# Puts a version that Jenkins already built and tested on a server, without taking the site down.
#
# THE ORIGINAL IS Jenkins_SCMC/zero-downtime/core.sh. Every site has a copy next to its own deploy script. Never edit a
# copy: change the original, run zero-downtime/test/run.sh, then copy it to every site (check-copies.sh tells which
# copies differ).
#
# The deploy script of a site sets the zd_ settings below, sources this file and calls: zd_main "$@"
# Jenkins calls that script over SSH: its key in ~/.ssh/authorized_keys can run nothing else, and the request arrives in
# SSH_ORIGINAL_COMMAND. By hand, from the project folder:
#   <the script> "image <full 40-character commit> sha256:<digest> ..."       one digest for each line of zd_images
#
# Lines it prints: "✗ " the deploy failed and why (Discord shows it), "⚠ " it worked but someone should know,
# "ℹ " information.
#
# Nothing is built here, and nothing is pruned: other sites run on these servers too.
#
# The switch: nginx sends requests to the containers named in .deploy/nginx/live.conf. The new containers start next to
# the old ones and are checked through nginx's private server on 127.0.0.1:8081 (.deploy/nginx/candidate.conf); only
# then live.conf names them. The old containers stop once nginx has finished every request it gave them. Between deploys
# neither file exists, and nginx uses the names of the services.
#
# Jenkins Abort closes the SSH connection, and the script notices at the next line it prints. Before the migrations it
# stops and puts back what it changed; from the migrations on it finishes the deploy, because migrations are not undone
# and the previous code may not run on the new schema. What it says after that is in .deploy/deploy.log.

# The site scripts set these, and the functions at the end run from traps
# shellcheck disable=SC2034,SC2317,SC2329
set -Eeuo pipefail

# ---------- settings, with the values most sites use ----------
: "${zd_branch:=main}"
: "${zd_compose_dir:=.}" "${zd_compose_file:=docker-compose.yml}"
: "${zd_proxy:=nginx}"
# Seconds: for uploads and long requests to finish, for the new version to answer, and for nginx to forget containers
# that are gone before it uses the names of the services again. An "upstream" with "resolve" remembers them for as long as
# its resolver says (valid=2s: set zd_settle=5); a name in a variable needs no wait
: "${zd_drain:=330}" "${zd_start_wait:=120}" "${zd_settle:=0}"
# Seconds a worker must stay up to count as running: its start-up (artisan optimize) and a little more
: "${zd_worker_wait:=10}"
# MB that must be available before a second copy of the site starts, and how long to wait for it
: "${zd_min_free_mb:=250}" "${zd_free_wait:=120}"
# One deploy at a time on each server, whatever the site
: "${zd_host_lock:=${HOME:-/tmp}/.scmc-deploy.lock}" "${zd_host_lock_wait:=1200}"
: "${zd_render:=}" "${zd_backup_place:=backups/}"
[ -n "${zd_images+x}" ] || zd_images=()                           # "<key> <registry name> <local name> <service that runs it>"
[ -n "${zd_switch+x}" ] || zd_switch=()                           # "<service> <nginx variable> <port>"
[ -n "${zd_workers+x}" ] || zd_workers=()                         # recreated after the switch
[ -n "${zd_check+x}" ] || zd_check=(/up)                          # must answer 200 on 127.0.0.1:8081 in nginx
[ -n "${zd_public+x}" ] || zd_public=()                           # "<image key> <folder in the image> <folder in .deploy/public>"
[ -n "${zd_prune_public+x}" ] || zd_prune_public=()               # folders of .deploy/public with a hash in every name
[ -n "${zd_link_public+x}" ] || zd_link_public=()                 # big files on the server, hard-linked into .deploy/public
[ -n "${zd_required+x}" ] || zd_required=(.env)                   # files the server must have
[ -n "${zd_restart_if_changed+x}" ] || zd_restart_if_changed=()   # "<service> <path in the project>"

# Functions a site writes. They run where a failure is handled, so "set -e" does not work inside them: join commands
# with && and let the last one be the answer. zd_backup must exist
#   zd_backup          a dump from before this version; runs while the code of the previous version is still in place
#   zd_pending_sql     prints the SQL of the migrations that have not run yet, from the new image and the new code
#   zd_migrate         runs them
#   zd_after_switch    e.g. artisan cache:clear
#   zd_cleanup         what the site also cleans up on its server
#   zd_legacy <request>  deploys a commit from before the move to this script
zd_laravel() { # <service>: the migrations of a Laravel site
    zd_laravel_service=$1
    zd_pending_sql() { compose run --rm --no-deps -T --entrypoint php "$zd_laravel_service" artisan migrate --pretend --force; }
    zd_migrate() { compose run --rm --no-deps -T --entrypoint php "$zd_laravel_service" artisan migrate --force; }
}

# With -f, compose never loads an override file: those belong to developer machines
compose() { docker compose --project-directory "$zd_compose_dir" -f "$zd_compose_file" "$@"; }
# The compose file of the commit being deployed, before the code changes. Only for reading it: files it mounts may not
# be there yet, and Docker would make folders in their place
compose_next() { docker compose --project-directory "$zd_compose_dir" -f .deploy/compose-next.yml "$@"; }
# Containers change permissions under storage/, which is not an edit
git() { command git -c core.fileMode=false "$@"; }

# ---------- what it says ----------
# Once the SSH connection is gone, what is still said goes to .deploy/deploy.log: nobody reads Jenkins any more
logging=0
toLog() {
    [ "$logging" = 0 ] || return 0
    [ -d .deploy ] || return 1
    exec >> .deploy/deploy.log 2>&1
    logging=1
    echo "--- $(date '+%F %T %Z') deploy of ${commit:-?}: the SSH connection closed"
}
# A line that cannot be written must not stop the clean-up. toLog runs outside any redirection, so that it moves
# stderr to the file for good too
say() {
    echo "$*" 2> /dev/null && return
    toLog && echo "$*" 2> /dev/null
    return 0
}
info() { say "ℹ $*"; }
warn() { say "⚠ $*"; }
fail() { reason="$*"; exit 1; }
quiet() { "$@" < /dev/null > /dev/null 2>&1; }

# ---------- what this run changed, so that a failure undoes exactly that and nothing a parallel run did ----------
# phase: check (nothing changed yet) · deploy (the backup is made, the code may change) · migrate (migrations started)
phase=check
retagged=0 code_switched=0 wrote_conf=0 live_new=0 started=0 placed=0 proxy_replaced=0 serving=0
commit="" previous="" reason="" err_line="" check_proxy=""
digests=() services=()
declare -A old=() new=() # <service> → container id

# SQL that breaks the version still serving: a table or column that is dropped or renamed. MySQL writes "drop `name`"
# for a column, Postgres "drop column". Indexes and foreign keys are not a problem.
# Never "command | grep -q" here: grep stops reading at the first match, and pipefail then turns a match into a failure
isDestructive() { # <sql>
    grep -Eiq 'drop table|rename table|alter table [^;]*[ ,](drop column|drop `|rename (column|to) )' <<< "${1//$'\n'/ }"
}

containerName() { local name; name=$(docker inspect -f '{{.Name}}' "$1") && echo "${name#/}"; }
restarts() { docker inspect -f '{{.RestartCount}}' "$1" 2> /dev/null || echo 0; }
availableMb() { awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo; }
lastLine() { grep -v '^[[:space:]]*$' <<< "$1" | tail -n 1 | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' || true; }
# Does the compose file of this commit give nginx the folder that live.conf is in
usesSwitch() { grep -q '\.deploy/nginx' <<< "$(git show "$1:${zd_compose_file#./}" 2> /dev/null)"; }

# ---------- nginx ----------
proxyId() { compose ps -q "$zd_proxy" 2> /dev/null | head -1; }
# Can the running nginx be pointed at a container by name
canPoint() {
    local id
    id=$(proxyId) && [ -n "$id" ] \
        && grep -qx /etc/nginx/deploy <<< "$(docker inspect -f '{{range .Mounts}}{{println .Destination}}{{end}}' "$id")"
}

# git removes a folder whose last file is gone and makes it again for the next one. A container keeps the folder it
# started with, so nginx would read an empty one: it has to be recreated then
proxyStale() {
    local id source target seen
    id=$(proxyId) && [ -n "$id" ] || return 1
    while read -r source target; do
        [ -n "$target" ] && seen=$(docker exec "$id" stat -c %i "$target" 2> /dev/null < /dev/null) || continue
        [ "$seen" = "$(stat -c %i "$source" 2> /dev/null || echo gone)" ] || return 0
    done < <(docker inspect -f '{{range .Mounts}}{{if eq .Type "bind"}}{{println .Source .Destination}}{{end}}{{end}}' "$id")
    return 1
}

# nginx -s reload only signals the master and returns at once: for a moment the workers from before still take new
# connections, with the previous configuration. A check made then would ask the previous container, so this waits
# until none of those workers takes new connections (they may still finish the requests they serve)
# shellcheck disable=SC2016 # runs inside the nginx container, which expands it
reload_and_wait='
    workers() { ps -o pid,args | awk "NF == 4 && \$2 == \"nginx:\" && \$3 == \"worker\" { print \$1 }"; }
    [ -z "$1" ] || sh -c "$1" || exit 1
    # never a configuration without the switch: an empty folder is valid too, and closes the port
    nginx -T 2> /dev/null | grep -q /etc/nginx/deploy/ || exit 1
    before=" $(workers | tr "\n" " ") "
    nginx -t -q && nginx -s reload || exit 1
    for _ in $(seq 1 100); do
        left=0
        for pid in $(workers); do case "$before" in *" $pid "*) left=1 ;; esac; done
        [ "$left" = 0 ] && exit 0
        sleep 0.1
    done
    exit 1'
reloadNginx() { quiet compose exec -T "$zd_proxy" sh -c "$reload_and_wait" sh "$zd_render"; }

# nginx picks the container for a request only once the whole body has arrived, with the name it set when the request
# began. A worker from before a reload keeps such uploads, and every request it handed over, and exits once they are
# done. So once no worker is shutting down any more, the previous container has nothing left to do
# shellcheck disable=SC2016 # runs inside the nginx container, which expands it
drain_wait='
    end=$(( $(date +%s) + $1 ))
    while ps -o pid,args | awk "\$2 == \"nginx:\" && \$3 == \"worker\" && \$NF == \"down\" { n++ } END { exit !n }"; do
        [ "$(date +%s)" -lt "$end" ] || exit 1
        sleep 0.5
    done'
drainNginx() { quiet compose exec -T "$zd_proxy" sh -c "$drain_wait" sh "$zd_drain"; }

# Every service of zd_switch is in one file, so one reload moves them together
writeConf() { # <live|candidate> <old|new>
    local entry service variable port name
    local -n containers=$2
    for entry in "${zd_switch[@]}"; do
        read -r service variable port <<< "$entry"
        name=$(containerName "${containers[$service]}") || return 1
        # shellcheck disable=SC2016 # an nginx variable
        printf 'set $%s %s:%s;\n' "$variable" "$name" "$port"
    done > ".deploy/nginx/$1.conf.tmp"
    wrote_conf=1
    mv ".deploy/nginx/$1.conf.tmp" ".deploy/nginx/$1.conf"
}
removeConf() { rm -f .deploy/nginx/live.conf .deploy/nginx/candidate.conf; }

# ---------- is the new version up ----------
# The status code of a page of the new version, through the private server; 0 when nothing answered. The first one: wget
# follows a redirect, and the page it leads to may be the previous version
candidateStatus() { # <nginx container> <path>
    docker exec "$1" wget -q -S -T 10 -O /dev/null "http://127.0.0.1:8081$2" 2>&1 < /dev/null \
        | awk '$1 ~ /^HTTP\// && !c { c = $2 } END { print c + 0 }' || true
}
siteStatus() { # <port> <path>
    local code
    code=$(curl -s -m 10 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$1$2" || true)
    echo $((10#${code:-0}))
}
# A slow start is waited for; a page that answers with an error or a container that keeps crashing is not.
# Says why in $reason
waitPages() { # <seconds> <command that prints the status of the path added to it>
    local deadline=$((SECONDS + $1)) path code=0 errors=0 all service what="The new version"
    local -A before=()
    shift
    [ "${#new[@]}" -gt 0 ] || what="It"
    for service in "${!new[@]}"; do before[$service]=$(restarts "${new[$service]}"); done
    while [ "$SECONDS" -lt "$deadline" ]; do
        all=1
        for path in "${zd_check[@]}"; do
            code=$("$@" "$path")
            [ "$code" = 200 ] && continue
            all=0
            case "$code" in
                0 | 502 | 504) ;; # still starting
                *) errors=$((errors + 1)) ;;
            esac
            break
        done
        [ "$all" = 0 ] || return 0
        [ "$errors" -lt 5 ] || { reason="$what answers $path with $code"; return 1; }
        for service in "${!new[@]}"; do
            [ "$(restarts "${new[$service]}")" -lt $((${before[$service]} + 3)) ] \
                || { reason="The new $service container keeps crashing"; return 1; }
        done
        sleep 1
    done
    reason="$what did not answer $path in time (last answer: $code)"
    return 1
}
waitCandidate() { waitPages "$zd_start_wait" candidateStatus "$1"; }
waitSite() { waitPages "$zd_start_wait" siteStatus "$(compose port "$zd_proxy" 80 | head -1 | sed 's/.*://')"; }

# ---------- files nginx serves itself ----------
# public/ of the new version goes next to the files of earlier ones, for pages opened before the switch. Files are moved
# into place, never rewritten: someone may be downloading them. A file that has the name of an earlier one but other
# content waits until the switch (placePublic): the version that still serves uses the earlier one
sameFile() {
    if [ -L "$1" ] || [ -L "$2" ]; then
        [ "$(readlink "$1" || true)" = "$(readlink "$2" || true)" ]
    else
        cmp -s "$1" "$2"
    fi
}
copyPublic() {
    local entry key folder to file target
    rm -rf .deploy/public-next .deploy/public-old
    mkdir -p .deploy/public-next .deploy/public || return 1
    for entry in ${zd_public[@]+"${zd_public[@]}"}; do
        read -r key folder to <<< "$entry"
        mkdir -p ".deploy/public-next/$to" \
            && docker run --rm --user "$(id -u):$(id -g)" -v "$PWD/.deploy/public-next/$to:/zd-out" --entrypoint cp \
                "$(localName "$key"):latest" -R "$folder/." /zd-out/ < /dev/null || return 1
    done
    # the version that stops serving today: its files are kept for a week from now, not from when they were copied
    if [ -f .deploy/public-files ]; then
        (cd .deploy/public && xargs -0 -r touch -c -h -- < ../public-files) || return 1
    fi
    (cd .deploy/public-next && find . \( -type f -o -type l \) -print0) > .deploy/public-files-next || return 1
    : > .deploy/public-changed
    while IFS= read -r -d '' file; do
        target=.deploy/public/$file
        if [ ! -e "$target" ] && [ ! -L "$target" ]; then
            mkdir -p "$(dirname "$target")" && mv -T ".deploy/public-next/$file" "$target" || return 1
        elif sameFile ".deploy/public-next/$file" "$target"; then
            touch -c -h "$target" || return 1
        else
            printf '%s\0' "$file" >> .deploy/public-changed
        fi
    done < .deploy/public-files-next
    for file in ${zd_link_public[@]+"${zd_link_public[@]}"}; do
        mkdir -p "$(dirname ".deploy/public/${file#public/}")" && ln -f "$file" ".deploy/public/${file#public/}" || return 1
    done
}
# Right before the switch. The earlier files stay in .deploy/public-old until the deploy is over
placePublic() {
    local file
    placed=1
    while IFS= read -r -d '' file; do
        mkdir -p "$(dirname ".deploy/public-old/$file")" && ln -f ".deploy/public/$file" ".deploy/public-old/$file" \
            && mv -fT ".deploy/public-next/$file" ".deploy/public/$file" || return 1
    done < .deploy/public-changed
}
unplacePublic() {
    local file
    while IFS= read -r -d '' file; do
        if [ -e ".deploy/public-old/$file" ] || [ -L ".deploy/public-old/$file" ]; then
            mv -fT ".deploy/public-old/$file" ".deploy/public/$file" || true
        fi
    done < .deploy/public-changed
}
prunePublic() {
    local folder
    rm -rf .deploy/public-next .deploy/public-old
    for folder in ${zd_prune_public[@]+"${zd_prune_public[@]}"}; do
        [ ! -d ".deploy/public/$folder" ] || find ".deploy/public/$folder" -type f -mtime +6 -delete 2> /dev/null || true
    done
}

# ---------- images ----------
localName() { # <key>
    local entry key registry name rest
    for entry in "${zd_images[@]}"; do
        read -r key registry name rest <<< "$entry"
        [ "$key" != "$1" ] || { echo "$name"; return 0; }
    done
    return 1
}
eachImage() { # <function>: calls it with <registry name> <local name> <service> <digest>
    local i key registry name service
    for i in "${!zd_images[@]}"; do
        read -r key registry name service <<< "${zd_images[$i]}"
        "$1" "$registry" "$name" "$service" "${digests[$i]}" || return 1
    done
}
pullImage() { quiet docker pull --quiet "$1@$4" || { reason="The image $1 could not be pulled from the registry"; return 1; }; }
keepImage() {
    local container
    container=$(compose ps -aq "$3" 2> /dev/null | head -1)
    [ -n "$container" ] || return 0
    docker tag "$(docker inspect -f '{{.Image}}' "$container")" "$2:previous" 2> /dev/null \
        || { reason="The image of the running $3 container is gone, so there would be no way back"; return 1; }
}
nameImage() { docker tag "$1@$4" "$2:latest"; }
unnameImage() { ! docker image inspect "$2:previous" > /dev/null 2>&1 || docker tag "$2:previous" "$2:latest"; }
# Only images of this site, by name. A pulled image also keeps its registry name and would stay on the disk with it
dropImage() {
    quiet docker image rm "$2:previous" || true
    docker image ls --digests --format '{{.Repository}}@{{.Digest}}' "$1" \
        | grep -vF "@$4" | sort -u | xargs -r docker image rm > /dev/null 2>&1 || true
}

# ---------- containers ----------
# What serves the site: the commit, then "<service> <container id>" a line. Written before the code changes and again at
# the switch, so that the next deploy knows it when this one is cut off
record() { # <commit> <old|new>
    local service
    local -n containers=$2
    { echo "$1"; for service in "${services[@]}"; do echo "$service ${containers[$service]}"; done; } > .deploy/serving.tmp \
        && mv -f .deploy/serving.tmp .deploy/serving
}
recorded() { sed -n "s/^$1 //p" .deploy/serving 2> /dev/null || true; } # <service>
# The record counts only while the containers in it run: a person may have gone back, or forward, by hand
servingCommit() {
    local service serves
    serves=$(head -n 1 .deploy/serving 2> /dev/null || true)
    for service in "${services[@]}"; do [ "$(recorded "$service")" = "${old[$service]}" ] || serves=""; done
    git cat-file -e "${serves:-none}^{commit}" 2> /dev/null || serves=$(git rev-parse HEAD)
    echo "$serves"
}

# A deploy that was cut off (the server lost power, the script was killed) can leave a second container. The one that
# live.conf names has the site; nginx of the setup from before does not read live.conf, so there the record tells
settleLeftovers() {
    local entry service variable port id name keep advice cut=0 pointed=0
    local -a running
    ! canPoint || pointed=1
    # the second nginx of switchByNewProxy
    docker ps -aq --filter "label=zd.check=$PWD" | xargs -r docker rm -f > /dev/null 2>&1 || true
    for entry in "${zd_switch[@]}"; do
        read -r service variable port <<< "$entry"
        # docker compose would start a stopped one again as the new container, with the image it was made from
        for id in $(compose ps -aq --status exited --status created --status dead "$service" 2> /dev/null || true); do
            [ -n "$(compose ps -q "$service" 2> /dev/null)" ] || break
            quiet docker rm "$id" || fail "A stopped $service container is left from before and could not be removed: docker rm $id"
            info "Removed a stopped $service container left from before (${id:0:12})"
        done
        mapfile -t running < <(compose ps -q "$service" 2> /dev/null || true)
        [ "${#running[@]}" -gt 0 ] \
            || fail "The $service container is not running. Start the site first: docker compose --project-directory $zd_compose_dir -f $zd_compose_file up -d --no-build"
        old[$service]=${running[0]}
        [ "${#running[@]}" -gt 1 ] || continue
        cut=1
        old[$service]=""
        name=$(sed -n "s/^set \\\$$variable \\(.*\\):$port;\$/\\1/p" .deploy/nginx/live.conf 2> /dev/null || true)
        keep=$(recorded "$service")
        for id in "${running[@]}"; do
            if [ "$pointed" = 1 ]; then
                [ "$(containerName "$id")" != "$name" ] || old[$service]=$id
            else
                [ "$id" != "$keep" ] || old[$service]=$id
            fi
        done
        if [ -z "${old[$service]}" ]; then
            advice="nginx sends the site to all of them: keep the newest"
            [ "$pointed" = 1 ] || advice="nginx still uses the one from before the deploy: keep the oldest"
            fail "More than one $service container is running ($(docker inspect -f '{{.Name}} created {{.Created}}' "${running[@]}" | tr -d / | paste -sd , -)). $advice, and remove the others: docker stop <name> && docker rm <name>"
        fi
    done
    [ "$cut" = 1 ] || return 0
    rm -f .deploy/nginx/candidate.conf
    if [ "$pointed" = 1 ] && ! proxyStale; then
        # nginx may still run with an earlier live.conf than the file on the disk
        { reloadNginx && drainNginx; } || fail "nginx could not be reloaded to clean up after a deploy that was cut off"
    fi
    for service in "${!old[@]}"; do
        for id in $(compose ps -q "$service" | grep -vxF "${old[$service]}" || true); do
            # nobody uses it any more, and one that is still starting does not hear the signal
            quiet docker stop -t 30 "$id" || true
            quiet docker rm -f "$id" || true
            info "Removed a second $service container left by a deploy that was cut off (${id:0:12})"
        done
    done
}
removeCandidates() {
    local service
    [ -z "$check_proxy" ] || quiet docker rm -f "$check_proxy" || true
    [ "$started" = 1 ] || return 0
    for service in "${!old[@]}"; do
        compose ps -aq "$service" 2> /dev/null | grep -vxF "${old[$service]}" | xargs -r docker rm -f > /dev/null 2>&1 || true
    done
}
# The services whose part of the compose file is not what their container was made from
changedServices() { # <what compose config --hash prints>
    local service hash have
    while read -r service hash; do
        have=$(compose ps -aq "$service" 2> /dev/null | head -1 | xargs -r docker inspect -f '{{index .Config.Labels "com.docker.compose.config-hash"}}' || true)
        [ "$hash" = "$have" ] || echo "$service"
    done <<< "$1"
}
# The networks and volumes of a compose file. When one of them changes, any compose command stops every container of the
# site, and afterwards they no longer find each other by name until they are made again: not something for a deploy
sharedParts() { # <compose file>
    docker compose --project-directory "$zd_compose_dir" -f "$1" config 2> /dev/null \
        | awk '/^[^ ]/ { p = ($1 == "networks:" || $1 == "volumes:") } p'
}
among() { local item=$1 other; shift; for other in "$@"; do [ "$other" != "$item" ] || return 0; done; return 1; }

# ---------- the way back ----------
# Before the new version serves anyone: put back what this run changed
rollBack() {
    # a reload to the new version may have worked although it was reported as failed: back to the previous one, and the
    # new one finishes the requests it was given
    if [ "$live_new" = 1 ] && [ "$proxy_replaced" = 0 ] && canPoint; then
        writeConf live old && reloadNginx || true
        drainNginx || true
    fi
    # then the new containers: without live.conf the name of the service also reaches them
    removeCandidates
    [ "$placed" = 0 ] || unplacePublic
    if [ "$code_switched" = 1 ]; then
        git reset --quiet --hard "$previous" 2> /dev/null \
            || say "✗ The previous code could not be put back. Run: git reset --hard $previous"
    fi
    # after the code: nginx loads the configuration of the previous version again
    if [ "$wrote_conf" = 1 ]; then
        [ "$started" = 0 ] || sleep "$zd_settle"
        removeConf
    fi
    if [ "$proxy_replaced" = 1 ]; then
        quiet compose up -d --no-build --no-deps --force-recreate "$zd_proxy" || true
    elif [ "$wrote_conf" = 1 ] && canPoint && ! proxyStale; then
        # with a stale folder nginx keeps what it has loaded, which names the containers that serve; the next deploy
        # recreates it
        reloadNginx || true
    fi
    [ "$retagged" = 0 ] || eachImage unnameImage || true
}

finish() {
    local rc=$? why
    trap - EXIT
    trap '' INT TERM HUP PIPE
    set +e
    [ "$rc" -ne 0 ] || return 0
    why=${reason:-"An unexpected error at line ${err_line:-?} of the deploy script"}
    if [ "$serving" = 1 ]; then
        say "✗ The new version serves the site, but a later step failed: $why"
    else
        rollBack
        new=()
        if [ "$phase" != check ] && ! waitSite; then
            say "✗ $why. The previous version does not answer either ($reason): the site needs attention now"
            exit "$rc"
        fi
        case $phase in
            check) say "✗ $why. Nothing was changed" ;;
            deploy) say "✗ $why. The previous version is still serving; no migration ran" ;;
            *) say "✗ $why. The previous version is still serving; migrations that already ran were not undone (the dump from before them is in $zd_backup_place)" ;;
        esac
    fi
    exit "$rc"
}

# The SSH connection closed (PIPE on the next line written: Jenkins Abort), or a signal from a person. From the
# migrations on, the run goes on to the end (see the top of this file); before them it stops and puts things back
onSignal() {
    # what is still printed goes to a file from now on: writing to a closed connection would stop each command
    [ "$1" = INT ] || toLog || true
    # 0, or bash up to 5.2 takes the interrupted command for a failure and ends the run
    if [ "$serving" = 1 ] || [ "$phase" = migrate ]; then return 0; fi
    reason="Stopped by $1 (the SSH connection from Jenkins closed, or someone stopped it)"
    exit 1
}

# ---------- the switch ----------
startCandidates() {
    local service scale=()
    for service in "${services[@]}"; do scale+=(--scale "$service=2"); done
    started=1
    quiet compose up -d --no-build --no-deps --no-recreate "${scale[@]}" "${services[@]}" \
        || fail "The new containers could not be created"
    for service in "${services[@]}"; do
        new[$service]=$(compose ps -aq "$service" | grep -vxF "${old[$service]}" | head -1 || true)
        [ -n "${new[$service]}" ] || fail "The new $service container could not be found"
    done
}
showLogs() {
    local service
    for service in "${services[@]}"; do docker logs --tail 20 "${new[$service]}" >&2 2>&1 || true; done
}

# The usual way: nginx keeps running and is reloaded, which cuts nobody off
switchByReload() {
    writeConf candidate new && reloadNginx || fail "nginx could not be reloaded with the new configuration"
    info "Waiting for the new version to answer"
    waitCandidate "$(proxyId)" || { showLogs; fail "$reason"; }
    placePublic || fail "The public files of the new version could not be put in place"
    live_new=1
    writeConf live new && reloadNginx || fail "nginx could not be pointed at the new version"
    serving=1
    record "$commit" new
    info "The new version serves the site. The previous containers finish the requests they have, then stop"
    drainNginx || warn "Requests or uploads for the previous version were still running after $zd_drain seconds; some may have been cut off"
}
# When the nginx container itself changes (and the first time a site uses this script): a second nginx without a port
# checks the new version, then nginx is recreated. The site does not answer while it is
switchByNewProxy() {
    writeConf candidate new || fail "The new containers could not be named"
    check_proxy=$(compose run -d --no-deps -T -l "zd.check=$PWD" "$zd_proxy" < /dev/null 2> /dev/null | tail -1) && [ -n "$check_proxy" ] \
        || fail "nginx of the new version does not start"
    info "Waiting for the new version to answer"
    waitCandidate "$check_proxy" || { showLogs; fail "$reason"; }
    quiet docker rm -f "$check_proxy" || true
    check_proxy=""
    placePublic || fail "The public files of the new version could not be put in place"
    live_new=1
    writeConf live new || fail "The new containers could not be named"
    proxy_replaced=1
    quiet compose up -d --no-build --no-deps --force-recreate -t 5 "$zd_proxy" || fail "nginx of the new version did not start"
    waitSite || { showLogs; fail "$reason"; }
    serving=1
    record "$commit" new
    info "The new version serves the site"
}
stopPrevious() {
    local service id
    for id in "${old[@]}"; do quiet docker stop -t "$zd_drain" "$id" & done
    # a signal ends "wait" early, and from the migrations on nothing may end this run
    while [ -n "$(jobs -pr)" ]; do wait || true; done
    for service in "${!old[@]}"; do
        quiet docker rm "${old[$service]}" || warn "The previous $service container could not be removed: docker rm -f ${old[$service]:0:12}"
    done
    sleep "$zd_settle"
    removeConf
    reloadNginx || warn "nginx was not reloaded after the switch; run: docker compose --project-directory $zd_compose_dir -f $zd_compose_file exec $zd_proxy nginx -s reload"
}
# They never end on their own, so one that starts again and again cannot run this code
startWorkers() {
    local service id
    local -A before=()
    [ "${#zd_workers[@]}" -gt 0 ] || return 0
    quiet compose up -d --no-build --no-deps --force-recreate "${zd_workers[@]}" || fail "Recreating ${zd_workers[*]} failed"
    for service in "${zd_workers[@]}"; do before[$service]=$(restarts "$(compose ps -aq "$service" | head -1)"); done
    sleep "$zd_worker_wait"
    for service in "${zd_workers[@]}"; do
        id=$(compose ps -aq "$service" | head -1)
        if [ "$(restarts "$id")" != "${before[$service]}" ]; then
            docker logs --tail 20 "$id" >&2 2>&1 || true
            fail "The $service container keeps crashing"
        fi
    done
}

# In a function, because git may replace the files while they run
zd_main() {
    local request="${SSH_ORIGINAL_COMMAND:-${1:-}}" entry service path output hashes changed proxy_changed=0 end
    trap 'err_line="$LINENO"' ERR
    trap finish EXIT
    trap 'onSignal INT' INT
    trap 'onSignal TERM' TERM
    trap 'onSignal HUP' HUP
    trap 'onSignal PIPE' PIPE

    # ---------- 1. may this run deploy at all ----------
    [[ "$request" =~ ^image\ ([0-9a-f]{40})((\ sha256:[0-9a-f]{64})+)$ ]] \
        || fail "Expected: image <full 40-character commit> sha256:<digest> ... (${#zd_images[@]} digests)"
    commit="${BASH_REMATCH[1]}"
    read -r -a digests <<< "${BASH_REMATCH[2]}"
    exec 9< .git
    flock -n 9 || fail "Another deployment of this site is running"
    [ "$(git symbolic-ref --short HEAD)" = "$zd_branch" ] || fail "This folder is not on branch $zd_branch"
    # when the owner of a tracked file changed, git takes it for an edited one until the index is refreshed
    git update-index -q --refresh || true
    git diff --quiet HEAD || fail "Files were edited on the server (see git status). Make the change in the project and push it instead"
    for path in "${zd_required[@]}"; do [ -e "$path" ] || fail "$path is missing on this server"; done
    git fetch --quiet origin "$zd_branch" || fail "git fetch of $zd_branch failed"
    # made here, so that docker does not make them owned by root
    mkdir -p .deploy/nginx .deploy/public
    git merge-base --is-ancestor "$commit" "origin/$zd_branch" || fail "This commit is not in $zd_branch"

    exec 8> "$zd_host_lock"
    if ! flock -n 8; then
        info "Another site on this server is being deployed; waiting for it"
        flock -w "$zd_host_lock_wait" 8 || fail "Another site on this server was still being deployed after $((zd_host_lock_wait / 60)) minutes"
    fi

    for entry in "${zd_switch[@]}"; do services+=("${entry%% *}"); done
    settleLeftovers
    previous=$(servingCommit)
    git merge-base --is-ancestor "$previous" "$commit" || fail "The server already has newer code than this commit"

    if ! usesSwitch "$commit"; then
        declare -F zd_legacy > /dev/null || fail "The compose file of this commit has no .deploy/nginx, so it cannot be deployed without downtime"
        removeConf
        rm -f .deploy/serving
        trap - ERR EXIT INT TERM HUP PIPE
        zd_legacy "$request"
        exit
    fi
    [ "${#digests[@]}" = "${#zd_images[@]}" ] || fail "Expected ${#zd_images[@]} digests, one for each image, and got ${#digests[@]}"

    # ---------- 2. the images, and room for a second copy of the site ----------
    eachImage pullImage || fail "$reason"
    end=$((SECONDS + zd_free_wait))
    while [ "$(availableMb)" -lt "$zd_min_free_mb" ]; do
        [ "$SECONDS" -lt "$end" ] || fail "This server has only $(availableMb) MB of memory available, and a deploy needs $zd_min_free_mb MB"
        sleep 5
    done
    eachImage keepImage || fail "$reason"
    retagged=1
    eachImage nameImage || fail "The new images could not be named"

    # ---------- 3. what this version changes ----------
    git show "$commit:${zd_compose_file#./}" > .deploy/compose-next.yml
    hashes=$(compose_next config --hash='*' 2> /dev/null) \
        || fail "The compose file of this version cannot be read ($(lastLine "$(compose_next config --hash='*' 2>&1 || true)"))"
    # with the file that is here, not the one of $previous: a person who applied the change has merged the commit
    [ "$(sharedParts "$zd_compose_file")" = "$(sharedParts .deploy/compose-next.yml)" ] \
        || fail "The networks or volumes in $zd_compose_file changed, and applying that stops the whole site for a moment. A person does it at a quiet time: git merge --ff-only $commit && docker compose --project-directory $zd_compose_dir -f $zd_compose_file up -d --no-build --force-recreate; then press Build again"
    changed=$(changedServices "$hashes")
    for service in $changed; do
        if [ "$service" = "$zd_proxy" ]; then
            proxy_changed=1
            warn "The $zd_proxy container changed and is recreated in this deploy: the site does not answer for a few seconds"
        elif ! among "$service" "${services[@]}" ${zd_workers[@]+"${zd_workers[@]}"}; then
            warn "$service changed in $zd_compose_file and was left as it is. A person recreates it: docker compose --project-directory $zd_compose_dir -f $zd_compose_file up -d --no-build --no-deps $service"
        fi
    done
    # A line at each step: Jenkins Abort is noticed only when a line cannot be written (see the top of this file)

    # ---------- 4. backup: a migration that drops something cannot be undone by going back to the old code ----------
    info "Backing up the database"
    output=$(zd_backup < /dev/null 2>&1) || fail "Database backup failed ($(lastLine "$output"))"
    phase=deploy

    # ---------- 5. nginx keeps to the containers it has, by name; the name of the service is about to mean both ----------
    record "$previous" old
    if canPoint && ! proxyStale; then
        writeConf live old && reloadNginx || fail "nginx could not be reloaded"
        # uploads that began before go to the name of the service
        drainNginx || warn "An upload that began before the deploy was still arriving after $zd_drain seconds; it may reach the new version before it is checked"
    fi

    # ---------- 6. the code: compose file, nginx configuration, scripts, and the files nginx serves ----------
    info "Putting the code of ${commit:0:7} in place"
    code_switched=1
    git update-index -q --refresh || true
    git reset --quiet --hard "$commit"
    copyPublic || fail "The public files of the new version could not be copied"
    output=$(compose run --rm --no-deps -T "$zd_proxy" nginx -t -q < /dev/null 2>&1) \
        || fail "The nginx configuration of the new version does not pass nginx -t ($(lastLine "$(grep -F emerg <<< "$output" || echo "$output")"))"
    if [ "$proxy_changed" = 0 ] && canPoint && proxyStale; then
        proxy_changed=1
        warn "A folder that $zd_proxy uses was replaced, so $zd_proxy is recreated in this deploy: the site does not answer for a few seconds"
    fi
    if declare -F zd_pending_sql > /dev/null; then
        output=$(zd_pending_sql < /dev/null 2>&1) \
            || fail "The pending migrations could not be read: the database did not answer, or a migration is broken ($(lastLine "$output"))"
        if isDestructive "$output"; then
            warn "A migration drops or renames a table or column, so the previous version may give errors until the switch"
        fi
    fi

    # ---------- 7. migrations, once, from the new image ----------
    info "Running the migrations. From here on this deploy finishes even if the build is aborted"
    phase=migrate
    if declare -F zd_migrate > /dev/null; then
        output=$(zd_migrate < /dev/null 2>&1) || { tail -n 20 <<< "$output" >&2 || true; fail "A migration failed"; }
    fi

    # ---------- 8. the switch ----------
    startCandidates
    if [ "$proxy_changed" = 1 ] || ! canPoint; then switchByNewProxy; else switchByReload; fi
    stopPrevious

    # ---------- 9. the rest of this version ----------
    mv -f .deploy/public-files-next .deploy/public-files
    startWorkers
    if declare -F zd_after_switch > /dev/null; then
        zd_after_switch < /dev/null > /dev/null || warn "The clean-up after the switch failed (zd_after_switch in the deploy script)"
    fi
    for entry in ${zd_restart_if_changed[@]+"${zd_restart_if_changed[@]}"}; do
        read -r service path <<< "$entry"
        git diff --quiet "$previous" "$commit" -- "$path" || quiet compose restart "$service" || warn "$service could not be restarted"
    done
    prunePublic
    eachImage dropImage
    if declare -F zd_cleanup > /dev/null; then zd_cleanup < /dev/null || true; fi

    info "Deployment finished: $(git log -1 --format='%h %s')"
}
