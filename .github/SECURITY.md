# Security Policy

## Supported versions

Only the site built from the latest `dev` branch is supported.

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

Report it privately through GitHub:
[**Report a vulnerability**](https://github.com/Im-Fran/im-fran.dev/security/advisories/new).

Include what the issue is, what an attacker gets out of it, and steps to reproduce.
You can expect an acknowledgement within a few days.

## Scope

A static site plus a small Cloudflare Worker that takes payments through PayPal and stores
donor names, messages and email addresses in D1. Supporters sign in with Discord; their account and
subscription IDs are stored, and a bot gives them a role.

In scope, for example: getting a coupon or publishing a message without paying, reading
donor emails, getting the Supporter role without paying, forging a session or a PayPal webhook, script injection, redirecting payments, leaking the Worker's secrets, or a
compromised dependency or build pipeline.

Out of scope: vulnerabilities in PayPal, voxel.shop, Cloudflare or linked sites.
