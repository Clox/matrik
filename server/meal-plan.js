import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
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
    update(revision, action, loadRecipes) {
      const result = queue.then(async () => {
        const current = await read();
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
        const next = {
          ...applyMealPlanAction(
            current,
            action,
            recipes,
            randomUUID,
            new Date().toISOString(),
          ),
          revision: revision + 1,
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
