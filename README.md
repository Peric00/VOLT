## Overview

**VOLT** is a real-time arena shooter for two to eight players. Create a private room, share the code and compete for the most kills in a five-minute match.

It runs in the browser on desktop and mobile. You can [play it locally](#getting-started) without an account.

## Screenshots

These screenshots show a local match between four fictional players.

![Match with four players, health bars, projectiles and a countdown timer](docs/images/match.png)

*A match in progress. The ring marks your own player.*

<img src="docs/images/start.png" width="49%" alt="Start page with fields for a nickname and a room code"> <img src="docs/images/lobby.png" width="49%" alt="Lobby with a room code and four of eight players">

*Left: create or join a room. Right: the host starts the match from the lobby.*

<img src="docs/images/results.png" width="56%" alt="Results with the winner and each player's kills and deaths"> <img src="docs/images/mobile.png" width="42%" alt="Match on a phone with a touch joystick and a dash button">

*Left: final results. Right: touch controls on a phone.*

## Features

- **Private rooms** — Create a room and invite others with a four-character code.
- **Lobby** — See who has joined. The host can start with at least two players.
- **Combat** — Move, aim, shoot and dash. Four hits defeat a player, who returns after three seconds.
- **Results** — See the winner and every player's kills and deaths. Fewer deaths break a tie.
- **Desktop and touch controls** — Play with a keyboard and mouse, or hold your phone sideways and use the touch controls.

## System Architecture

A Cloudflare Worker serves the game and routes each room code to its own Durable Object. The room keeps the match in memory and runs the game 20 times per second.

```mermaid
flowchart LR
    Players["Browsers · HTML and Canvas"] -->|Load page| Worker["Cloudflare Worker"]
    Worker --> Assets["Static files"]
    Players -->|Create room · HTTP| Worker
    Players <-->|Play · WebSocket| Worker
    Worker <-->|One object per room code| Room["VoltRoom · Durable Object"]
    Room --> Storage[("Storage · marks the room as created")]
```

Browsers send movement, aim and actions. The server calculates positions, hits and scores, then sends the result to everyone in the room.

| Source | Purpose |
| --- | --- |
| [`src/index.ts`](src/index.ts) | Creates rooms and routes connections |
| [`src/room.ts`](src/room.ts) | Runs the lobby and the match |
| [`src/game.ts`](src/game.ts) | Game settings and shared types |
| [`public/index.html`](public/index.html) | Start page and lobby |
| [`public/arena.js`](public/arena.js) | Draws the match and reads player input |

## Tech Stack

| Area | Technology |
| --- | --- |
| Server | TypeScript, Cloudflare Workers, Durable Objects |
| Real-time updates | WebSockets |
| Browser client | JavaScript, HTML, CSS, Canvas 2D |
| Local development | Wrangler, Node.js |

[Third-party software and licenses](THIRD_PARTY.md)

## Getting Started

Install [Node.js](https://nodejs.org/) 22 or later, then run

```sh
git clone https://github.com/Peric00/VOLT.git
cd VOLT
npm ci
npm run dev
```

1. Open `http://localhost:8787`, enter a nickname and select **Create room**.
2. Open the same address in a second browser window and join with the room code.
3. Select **Start match** in the first window.

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | WASD or arrow keys | Drag on the left side |
| Aim and shoot | Move the mouse and click | Drag on the right side and release |
| Dash | Shift while moving | **Dash** button while moving |
