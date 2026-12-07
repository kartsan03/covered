import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createPublicKey, verify } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeBase58 } from '../lib/ui/base58.mjs';
import { loadKeypair, signTransaction } from '../scripts/swap-run.mjs';

function keyFile(dir, name) {
  const jwk = generateKeyPairSync('ed25519').privateKey.export({ format: 'jwk' });
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify([...Buffer.from(jwk.d, 'base64url'), ...Buffer.from(jwk.x, 'base64url')]));
  return { path, publicKey: Buffer.from(jwk.x, 'base64url') };
}

// A serialized transaction: signature slots, then a message whose header and first account key we control.
function transaction({ payer, signers = 1, versioned = true }) {
  const message = Buffer.concat([
    Buffer.from(versioned ? [0x80] : []),
    Buffer.from([signers, 0, 1, 2]), // header, then two account keys
    payer, Buffer.alloc(32, 7),
    Buffer.alloc(32, 9), // recent blockhash
    Buffer.from([0]), // no instructions
  ]);
  return { bytes: new Uint8Array(Buffer.concat([Buffer.from([signers]), Buffer.alloc(64 * signers), message])), message };
}

test('swap-run signs only a one-signer transaction paid by its own wallet, and keeps the secret out of the keypair object', () => {
  const dir = mkdtempSync(join(tmpdir(), 'swap-run-'));
  try {
    const own = keyFile(dir, 'own.json');
    const other = keyFile(dir, 'other.json');
    const key = loadKeypair(own.path);
    assert.equal(key.address, encodeBase58(own.publicKey));
    assert.deepEqual(Object.keys(key).sort(), ['address', 'signMessage']);

    for (const versioned of [true, false]) {
      const { bytes, message } = transaction({ payer: own.publicKey, versioned });
      const signed = signTransaction(bytes, key);
      const signature = signed.subarray(1, 65);
      const publicKey = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: own.publicKey.toString('base64url') }, format: 'jwk' });
      assert.ok(verify(null, message, publicKey, signature), versioned ? 'v0 message' : 'legacy message');
      assert.deepEqual(Buffer.from(signed.subarray(65)), message, 'message bytes unchanged');
      assert.ok(bytes.subarray(1, 65).every(b => b === 0), 'input left unsigned');
    }
    assert.throws(() => signTransaction(transaction({ payer: other.publicKey }).bytes, key), /not paid by this wallet/);
    assert.throws(() => signTransaction(transaction({ payer: own.publicKey, signers: 2 }).bytes, key), /exactly one signer/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
