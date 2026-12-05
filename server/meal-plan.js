import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  applyMealPlanAction,
  emptyMealPlan,
  mealActionNeedsRecipes,
} from "../shared/meal-plan.js";

export function mealPlanStore(file = path.resolve(".local/meal-plan.json")) {
  let queue = Promise.resolve();
  async function read() {
    try {
      return JSON.parse(await fs.readFile(file, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      return emptyMealPlan();
    }
  }

  return {
    read,
    update(
      revision,
      action,
      loadRecipes,
      operationId = null,
      generatedIds = [],
    ) {
      const result = queue.then(async () => {
        const current = await read();
        const digest = operationId
          ? createHash("sha256").update(JSON.stringify(action)).digest("hex")
          : null;
        if (operationId || generatedIds?.length) {
          const uuid =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
          if (
            !operationId ||
            !uuid.test(operationId) ||
            !Array.isArray(generatedIds) ||
            generatedIds.length > 16 ||
            generatedIds.some((id) => !uuid.test(id)) ||
            new Set(generatedIds).size !== generatedIds.length
          )
            throw Object.assign(new Error("Ogiltigt operations-ID."), {
              status: 400,
            });
          const previous = current.appliedOperations?.find(
            (item) => item.id === operationId,
          );
          if (previous) {
            if (previous.digest !== digest)
              throw Object.assign(
                new Error(
                  "Operations-ID har redan använts för en annan åtgärd.",
                ),
                { status: 409 },
              );
            return current;
          }
        }
        if (revision !== current.revision) {
          throw Object.assign(
            new Error(
              "Planen ändrades på en annan enhet. Den senaste versionen har hämtats. Försök igen.",
            ),
            { status: 409, plan: current },
          );
        }
        const recipes = mealActionNeedsRecipes(action?.type)
          ? await loadRecipes(action?.type)
          : [];
        let nextId = 0;
        const next = {
          ...applyMealPlanAction(
            current,
            action,
            recipes,
            () => generatedIds[nextId++] || randomUUID(),
            new Date().toISOString(),
          ),
          revision: revision + 1,
          ...(operationId
            ? {
                appliedOperations: [
                  ...(current.appliedOperations || []),
                  { id: operationId, digest },
                ].slice(-2000),
              }
            : {}),
        };
        await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
        const temp = `${file}.${randomUUID()}.tmp`;
        try {
          await fs.writeFile(temp, JSON.stringify(next), { mode: 0o600 });
          await fs.rename(temp, file);
        } finally {
          await fs.rm(temp, { force: true });
        }
        return next;
      });
      queue = result.catch(() => {});
      return result;
    },
  };
}
