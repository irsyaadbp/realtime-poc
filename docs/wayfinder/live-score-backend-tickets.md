# Live Score Backend Evaluation - Tickets

These local tickets are the initial frontier for the map in `live-score-backend-map.md`.

## Research - Define workload and event semantics

### Question

What are the workload assumptions and canonical event model for a live score: concurrent viewers, update rate, match lifecycle, event ordering, correction/replay behavior, retention, and source-feed constraints?

## Research - Compare Firebase RTDB + FCM

### Question

Can Firebase Realtime Database meet freshness, security, fan-out, reconnect, cost, and future mobile requirements with an acceptable data model and operational workflow?

## Research - Compare Cloud Firestore + FCM

### Question

Can Cloud Firestore meet the same requirements with a better document/query model, and are listener-read/index costs acceptable compared with RTDB download billing?

## Research - Compare Custom DB + SSE + push

### Question

What is the minimum reliable architecture and operating cost for a custom PostgreSQL/MySQL-backed service using SSE for open clients and FCM/APNs for background notifications?

## Prototype - Build equivalent realtime POCs

### Question

For the same score event model, how do Firebase RTDB, Cloud Firestore, and Custom DB + SSE compare on time-to-first-update, reconnect behavior, payload efficiency, authorization, and developer experience?

## Prototype - Validate notification seam

### Question

Can one domain event be routed consistently to open clients and, when policy allows, to mobile push notifications without coupling the score UI to the notification provider?

## Grilling - Make the architecture decision

### Question

Given measured POC results and workload assumptions, which option should be adopted now, what should remain replaceable, and what explicit triggers justify revisiting the choice?