# WildAlert Documentation

Technical documentation for the **WildAlert** wildlife rescue dispatch, triage, and coordination platform.

## Contents

1. [**Architecture Overview**](ARCHITECTURE.md)
   System topology, MongoDB schemas, incident lifecycle state machine, hybrid AI + rule triage pipeline, geospatial expanding-radius dispatch engine, vet handover, and offline PWA queuing.
2. [**API Reference**](API.md)
   Complete HTTP API endpoints across authentication, incident reporting & tracking, responder dispatch workflows, administration, public utilities, and operational data endpoints.
3. [**Configuration Guide**](CONFIGURATION.md)
   Environment variables for local development and production, dispatch parameters, vision AI setup (Gemini / Anthropic), Firebase Cloud Messaging (FCM) push notifications, SMTP email, and regional helplines.
4. [**Deployment Guide**](DEPLOYMENT.md)
   Production setup using Docker Compose or Node + MongoDB Atlas, reverse-proxy TLS requirements, single-process runtime constraints, admin bootstrapping, and database/upload backups.
5. [**Security & Privacy Model**](SECURITY.md)
   Image metadata stripping (EXIF/GPS/XMP/IPTC), file-signature validation, reporter contact consent gating, role-based access control (RBAC), rate limiting, and Content Security Policy (CSP).
