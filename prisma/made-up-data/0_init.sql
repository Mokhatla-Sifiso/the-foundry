INSERT INTO "user" ("id", "email", "updatedAt") VALUES ('u1', 'person@example.invalid', now());
INSERT INTO "session" ("id", "userId", "token", "expiresAt", "updatedAt") VALUES ('s1', 'u1', 't1', now(), now());
INSERT INTO "account" ("id", "userId", "accountId", "providerId", "updatedAt") VALUES ('a1', 'u1', 'x1', 'email', now());
INSERT INTO "verification" ("id", "identifier", "value", "expiresAt", "updatedAt") VALUES ('v1', 'person@example.invalid', '000000', now(), now());
INSERT INTO "admin_whitelist" ("id", "email", "name") VALUES ('w1', 'owner@example.invalid', 'Made Up');
INSERT INTO "recruiter_profile" ("id", "userId", "company", "role", "url", "updatedAt") VALUES ('r1', 'u1', 'Made Up', 'Tester', 'example.invalid', now());
INSERT INTO "consent_log" ("id", "userId", "action", "payload", "policyVer") VALUES ('c1', 'u1', 'grant', '{}', '1');
INSERT INTO "access_request" ("id", "email", "name", "tier", "kind", "detail", "updatedAt") VALUES ('q1', 'person@example.invalid', 'Made Up', 'guest', 'demo', '{}', now());
