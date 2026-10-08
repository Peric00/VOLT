
export { VoltRoom } from "./room";

interface Env {
	VOLT_ROOM: DurableObjectNamespace;
	ASSETS: Fetcher;
}

const ROOM_CHARACTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateRoomCode(): string {
	const bytes = new Uint8Array(4);
	crypto.getRandomValues(bytes);

	return Array.from(bytes, byte =>
		ROOM_CHARACTERS[byte % ROOM_CHARACTERS.length]
	).join("");
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);

		// Skapa ett nytt privat spelrum.
		if (url.pathname === "/api/create") {
			if (request.method !== "POST") {
				return new Response("Method not allowed", { status: 405 });
			}

			for (let attempt = 0; attempt < 5; attempt++) {
				const code = generateRoomCode();
				const room = env.VOLT_ROOM.getByName(code);

				const response = await room.fetch(
					new Request("https://volt.internal/create", {
						method: "POST"
					})
				);

				if (response.status === 201) {
					return Response.json({ code }, {
						status: 201,
						headers: { "Cache-Control": "no-store" }
					});
				}

				if (response.status !== 409) {
					return new Response("Could not create room", {
						status: 500
					});
				}
			}

			return new Response("Try again", { status: 503 });
		}

		// Anslut till ett rum via WebSocket.
		if (url.pathname.startsWith("/api/room/")) {
			const code = url.pathname.split("/")[3]?.toUpperCase();

			if (
				!code ||
				!/^[A-HJ-NP-Z2-9]{4}$/.test(code) ||
				url.pathname !== `/api/room/${code}`
			) {
				return new Response("Invalid room code", {
					status: 400
				});
			}

			const room = env.VOLT_ROOM.getByName(code);
			return room.fetch(request);
		}

		// Visa spelets webbsida.
		return env.ASSETS.fetch(request);
	}
} satisfies ExportedHandler<Env>;
