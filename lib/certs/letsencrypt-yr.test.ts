import { X509Certificate } from 'node:crypto';
import tls from 'node:tls';
import { describe, expect, test } from 'vitest';
import { LETSENCRYPT_YR_CHAIN } from './letsencrypt-yr';

const certs = LETSENCRYPT_YR_CHAIN.map((pem) => new X509Certificate(pem));
const cn = (c: X509Certificate) => /CN=(.+)$/m.exec(c.subject)?.[1];
const named = (name: string) => certs.find((c) => cn(c) === name)!;
const signedBy = (c: X509Certificate, issuer: X509Certificate) => c.checkIssued(issuer) && c.verify(issuer.publicKey);

describe('certificates used only for air4thai.com, which does not send its intermediate', () => {
  test('both intermediates that sign RSA certificates are there, as a renewal can switch between them', () => {
    expect(certs.map(cn).sort()).toEqual(['Root YR', 'YR1', 'YR2']);
  });
  test('they lead to a root Node already trusts, so no new root is trusted', () => {
    const x1 = tls.rootCertificates.map((pem) => new X509Certificate(pem)).find((c) => cn(c) === 'ISRG Root X1')!;
    expect(signedBy(named('Root YR'), x1)).toBe(true);
    expect(signedBy(named('YR1'), named('Root YR'))).toBe(true);
    expect(signedBy(named('YR2'), named('Root YR'))).toBe(true);
  });
});
