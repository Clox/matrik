import { createDeploymentApprovalServer } from "../../server/deployment-approval.js";

const host = "127.0.0.1";
const port = 4175;
const origin = `http://${host}:${port}`;
const requestId = "00000000-0000-4000-8000-000000000078";
const authority = {
  async proposal(id) {
    if (id !== requestId) return null;
    return {
      id,
      revision: "a7e58d11086acf84fa3904451c4a0f3223b63bd4",
      artifactSha256: "b".repeat(64),
      sourceTreeSha256: "c".repeat(64),
      verifiedAt: "2026-12-12T12:00:00.000Z",
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      status: "awaiting_operator",
      risk: { level: "normal" },
      tests: { result: "passed" },
      backupTests: { result: "passed" },
      build: { result: "passed" },
    };
  },
  async approve() { throw new Error("Förhandsvisning kan inte godkännas."); },
};

const portal = createDeploymentApprovalServer({ authority, host, port, origin });
await portal.listen();
console.log(`Isolerad driftportal-förhandsvisning: ${origin}/approve/${requestId}`);
const close = async () => { await portal.close(); process.exit(0); };
process.once("SIGINT", close);
process.once("SIGTERM", close);
