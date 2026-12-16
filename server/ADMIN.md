# Administrator access

Administrators use the existing sign-in page. To grant the role, first create the account normally, then run this command from the `server` directory with a valid `MONGO_URI`:

```sh
npm run admin:promote -- admin@example.com
```

Role assignment is intentionally not exposed through registration, profile updates, or an API endpoint. The command records the role grant in the audit log. Admin API requests independently load the current role and account status from MongoDB; the dashboard route is only a convenience, not an authorization boundary.

Administrators can view account identifiers and email addresses, but admin APIs do not return passwords, resume contents, or interview answer text. Disabling an account increments its token version, invalidating existing access tokens even if the account is later re-enabled.
