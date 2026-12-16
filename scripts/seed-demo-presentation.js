import crypto from "node:crypto";
import { database } from "../server/db.js";
import { createHousehold } from "../server/households.js";
import { readPublishedCatalog } from "../server/published-catalog.js";
import { applyMealPlanAction, emptyMealPlan, dateKey, shiftDate } from "../shared/meal-plan.js";

if (process.env.MATRIK_ENVIRONMENT !== "development" || !process.env.MATRIK_DEV_HOME ||
    !process.env.MATRIK_PUBLISHED_DIR?.startsWith(process.env.MATRIK_DEV_HOME + "/"))
  throw new Error("Demodata kräver en separat DEV-profil.");
const db = database();
try {
  const identity = (await db.query("SELECT current_database() AS db,current_user AS role")).rows[0];
  if (identity.db !== "matrik_dev" || identity.role !== "matrik_dev_app") throw new Error("Fel databas.");
  const account = (await db.query("SELECT id FROM accounts WHERE email='member@matrik.test' AND test_account=true AND system_admin=false")).rows[0];
  if (!account) throw new Error("Syntetiskt medlemskonto saknas.");
  let household = (await db.query("SELECT id FROM households WHERE name='Familjen Andersson' AND created_by=$1 AND closed_at IS NULL", [account.id])).rows[0];
  if (!household) household = await createHousehold(account.id, "Familjen Andersson");
  const recipes = (await readPublishedCatalog()).catalog.recipes;
  const ids = ["M007", "M022", "M025", "M014", "M010", "M006", "M031"];
  if (ids.some(id => !recipes.some(r => r.id === id))) throw new Error("Demorecept saknas i DEV-katalogen.");
  let plan = emptyMealPlan();
  const apply = action => { plan = applyMealPlanAction(plan, action, recipes, () => crypto.randomUUID()); };
  const firstDay = dateKey(new Date());
  ids.forEach((recipeId, day) => apply({ type: "add", recipeId, date: shiftDate(firstDay, day), servings: 4 }));
  const weekMealIds = plan.entries.map(entry => entry.id);
  ["M039", "M005"].forEach((recipeId, day) => apply({ type: "add", recipeId, date: shiftDate(firstDay, 7 + day), servings: 4 }));
  apply({ type: "generate", mealIds: weekMealIds, today: firstDay, from: firstDay, to: shiftDate(firstDay, 6) });
  const draftId = plan.draft.id;
  for (const item of plan.draft.items.slice(0, 5))
    apply({ type: "check", id: draftId, key: item.key, field: "home", value: true });
  apply({ type: "finalizeInventory", id: draftId });
  for (const item of plan.draft.items.filter(item => !plan.draft.checks[item.key]?.home).slice(0, 3))
    apply({ type: "check", id: draftId, key: item.key, field: "bought", value: true });
  await db.query("UPDATE household_plans SET document=$2,revision=revision+1,updated_at=now() WHERE household_id=$1",
    [household.id, JSON.stringify(plan)]);
  console.log("Familjen Andersson: sju dagar, inventeringsmarkeringar och avbockade inköp skapade i DEV.");
} finally { await db.end(); }
