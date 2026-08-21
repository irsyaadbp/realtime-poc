# Live Score Realtime POC - Sequence Swimlanes

These diagrams use the requested swimlane order: Vendor, BE, FCM, Database, FE.

> POC note: `GET /webhook/:matchId` deliberately executes all three diagrams so one vendor-style event can be compared side by side. A production deployment enables only its selected strategy.

## 1. Current DB + Firebase RTDB + FCM

```mermaid
sequenceDiagram
    participant V as Vendor
    participant BE as BE
    participant FCM as FCM (for push notification)
    box Database lane
        participant CurrentDB as Current DB
        participant RTDB as Firebase RTDB
    end
    participant FE as FE

    V->>BE: Match event webhook
    BE->>BE: Validate and normalize event
    BE->>CurrentDB: Save canonical score/event
    BE->>RTDB: Push event to matches/{matchId}/events
    BE->>FCM: Send push for important event
    RTDB-->>FE: Initial + new child event
    FCM-->>FE: Push notification
    FE->>RTDB: Listen to matches/{matchId}/events
```

## 2. Current DB + Cloud Firestore + FCM

```mermaid
sequenceDiagram
    participant V as Vendor
    participant BE as BE
    participant FCM as FCM (for push notification)
    box Database lane
        participant CurrentDB as Current DB
        participant Firestore as Cloud Firestore
    end
    participant FE as FE

    V->>BE: Match event webhook
    BE->>BE: Validate and normalize event
    BE->>CurrentDB: Save canonical score/event
    BE->>Firestore: Write matches/{matchId}/events/{eventId}
    BE->>FCM: Send push for important event
    Firestore-->>FE: Initial snapshot + future changes
    FCM-->>FE: Push notification
    FE->>Firestore: Listen to match event collection
```

## 3. Postgres / MySQL / Other DB + SSE + FCM

```mermaid
sequenceDiagram
    participant V as Vendor
    participant BE as BE
    participant FCM as FCM (for push notification)
    participant DB as Postgres / MySQL / Other DB
    participant FE as FE

    V->>BE: Match event webhook
    BE->>BE: Validate and normalize event
    BE->>DB: Save canonical score/event
    BE-->>FE: Publish score event over SSE
    BE->>FCM: Send push for important event
    FCM-->>FE: Push notification
    FE->>DB: Open match page and fetch current score
    FE->>BE: Open or reconnect SSE connection
    BE-->>FE: Stream future score events
```

## Shared event contract

```mermaid
sequenceDiagram
    participant V as Vendor
    participant BE as BE
    participant FCM as FCM (for push notification)
    participant DB as Database
    participant FE as FE

    V->>BE: Vendor callback
    BE->>DB: Persist normalized score
    DB-->>FE: Realtime update for open page
    BE->>FCM: Push only when notification policy matches
    FCM-->>FE: Open match page from notification
```

All three paths use the same `ScoreEvent` contract. The difference is where an open page gets the initial state and future updates; FCM is separate from that realtime connection.