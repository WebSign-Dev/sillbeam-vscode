# Shared Core contract reports

The JSON files and manifest are byte-for-byte copies of the Core verification
export at revision `50d9f9be2508db6bb05dd65e619e241e2c08fc0f` (PHP 8.5.4).
The sources are covered by the [Core MIT license](../../docs/reference/CORE-LICENSE).

Manifest SHA-256:
`00ae6f3f1804bb0f715cc762deb54d1bba0728334484f6cfee5051d7b8fa33d5`.

The unit runner checks the hash and expected exit of all 22 reports using
the same parser entry points as the extension. The manifest supplies the
CLI profile, exit and intended acceptance independently of the filename.
Git preserves the exact JSON bytes on every platform so checkouts retain
the upstream hashes.
Additional mutations exercise independent semantic invariants. For example,
the shared invalid Live success case contains a finding and an inconsistent
`valid` flag. The consumer test also corrects the flag while retaining the
finding in the final export to exercise verdict validation after schema validation.

The final Core verification export at `a23d178bb2887463936e365d0318d818160aa165`
has manifest SHA-256 `3f33d1157e416fa5717d7008d4834bf495e220056d40ebfa8db1127298a4128d`.
`final/` preserves its manifest and the changed payloads. Byte-identical payloads
are read from the historical directory and verified against the final manifest.
Each set expects 15 accepted and seven rejected reports.
