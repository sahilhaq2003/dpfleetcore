-- Admin-issued passwords (driver logins) must be changed by the user after first sign-in.
ALTER TABLE `users`
  ADD COLUMN `mustChangePassword` BOOLEAN NOT NULL DEFAULT false;
