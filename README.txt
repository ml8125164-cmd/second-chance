NOBODY FORGOTTEN — V4 NAVIGATION-FIXED STARTER
=============================

WHAT IS INCLUDED
- Responsive English-first web/PWA interface.
- Supabase email/password registration, sign-in and password recovery.
- Username uniqueness and worldwide member discovery RPC (verified accounts only).
- Database-backed age-banded communities and membership actions.
- Private same-age-band direct-message UI with Supabase Realtime subscription.
- Optional “Message not forgotten” kindness note on a private message.
- In-app message notification records.
- Block and report controls.
- Owner console with Supabase TOTP MFA (AAL2), report review, community pause/reactivation and audit log.
- Project URL and public publishable key prefilled in config.js for the Supabase project supplied by the owner.

IMPORTANT LIMITATIONS
This is a prepared starter, not a deployed production service. The SQL has not been run on your project and the browser app has not been tested against your live database. No APK or iOS native app has been built.

SETUP ORDER IN SUPABASE SQL EDITOR
1. Run supabase/schema.sql.
2. Run supabase/upgrade_v2.sql.
3. Run supabase/upgrade_v3.sql.
4. Create your account in the app and confirm its email.
5. Run supabase/upgrade_v4.sql to add contact lookup, avatar storage and profile photo support.
6. Open supabase/admin_setup.sql, replace OWNER_EMAIL@example.com with your exact account email, then run it.
7. In Supabase Auth settings, enable email confirmation and configure the allowed redirect URLs for your deployed HTTPS site.
8. Deploy this folder to an HTTPS static host.

SECURITY AND SAFEGUARDING
- The publishable key is intended for browser use; never add a secret/service_role key or database password to config.js.
- RLS is essential. Review policies before public launch.
- Age band selected during registration is self-declared, NOT proof of age. Discovery, communities and messaging intentionally require an independent verified age-assurance result. No provider is connected in this starter, so these areas will remain unavailable until one is integrated correctly.
- Do not use face-photo AI estimates as age proof or store raw identity/biometric images. Use a reputable provider and store only a signed verification result/age band where legally appropriate.
- Because this service could include minors, do not launch publicly until qualified safeguarding, moderation, privacy and legal review are complete.
- Owner console TOTP is an extra authentication step; keep recovery codes private.

FEATURES THAT STILL NEED WORK
- Translation is an optional UI hook only. It remains disabled until a trusted private LibreTranslate-compatible HTTPS endpoint is configured in config.js.
- Push notifications are not configured; notifications currently exist as database records only.
- No external age-assurance provider, human moderation operations, rate limiting, automated abuse detection, appeals process, backup automation, security audit, or legal approval is included.
- Test messaging, RLS, block/report behavior and admin permissions with separate test accounts before any launch.

V4 NOTES
- Fixed sidebar navigation so Safety, Profile, and Settings buttons outside the main navigation container open their corresponding views.
- V4 adds a custom Nobody Forgotten logo, profile-photo upload, saved profile preferences, notification center, and SQL support for conversation contacts.
- Discovery and messaging remain intentionally unavailable until a trusted independent age-assurance provider verifies a member. The current project has no provider credentials or verification webhook. A self-selected age band is not verification.
- Run upgrade_v4.sql once after V3. Do not expose service-role keys in browser files.


VALIDATION STATUS
- JavaScript syntax checked with Node.js.
- Navigation click handler corrected by code inspection.
- This is NOT a billion-times-tested or production-certified build. SQL execution, Supabase RLS, auth redirects, storage policies, realtime, and multi-account behavior still require testing in the owner's Supabase project.
- Several user-facing features remain gated by the missing independent age-assurance provider.
