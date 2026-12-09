import { describe, expect, test } from 'vitest';
import { verifyPassword } from './password';
import { DEFAULT_ADMIN_PASSWORD, DEFAULT_ADMIN_USERNAME, ensureFirstUser } from './seed';
import type { AdminUser } from './users';

type Created = { username: string; name: string; auth: string; passwordHash: string | null };

function fakeRepo(initial: AdminUser[] = [], failCreate = false) {
  const users = [...initial];
  const created: Created[] = [];
  return {
    created,
    repo: {
      async listUsers() {
        return users;
      },
      async createUser(input: Created) {
        if (failCreate) {
          users.push({ id: 99 } as AdminUser); // อีกตัวสร้างตัดหน้าไปแล้ว
          throw new Error('duplicate');
        }
        created.push(input);
        users.push({ id: users.length + 1, username: input.username } as AdminUser);
        return users.length;
      },
    },
  };
}

describe('first admin user', () => {
  test('creates admin with the default password hashed when there are no users', async () => {
    const { repo, created } = fakeRepo();
    expect(await ensureFirstUser(repo)).toBe(true);
    expect(created).toHaveLength(1);
    expect(created[0].username).toBe(DEFAULT_ADMIN_USERNAME);
    expect(created[0].auth).toBe('local');
    expect(created[0].passwordHash).not.toContain(DEFAULT_ADMIN_PASSWORD);
    expect(await verifyPassword(DEFAULT_ADMIN_PASSWORD, created[0].passwordHash as string)).toBe(true);
  });

  test('does nothing when a user already exists', async () => {
    const { repo, created } = fakeRepo([{ id: 1, username: 'somchai' } as AdminUser]);
    expect(await ensureFirstUser(repo)).toBe(false);
    expect(created).toHaveLength(0);
  });

  test('losing a race to another instance is not an error, other failures are', async () => {
    const lost = fakeRepo([], true);
    expect(await ensureFirstUser(lost.repo)).toBe(false);
    const broken = {
      async listUsers() {
        return [];
      },
      async createUser(): Promise<number> {
        throw new Error('db down');
      },
    };
    await expect(ensureFirstUser(broken)).rejects.toThrow('db down');
  });
});
