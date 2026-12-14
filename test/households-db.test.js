import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { accountFromGoogle, createHousehold, renameHousehold, registerAccount, updateAccountName, membershipsFor,
  setMembershipVisibility, changeMemberRole, linkPerson, unlinkPerson,
  leaveHousehold, removeMember, closeHousehold, postgresMealPlanStore } from "../server/households.js";
import { createInvitation, previewInvitation, acceptInvitation, revokeInvitation,
  invitationCode, invitationDigest } from "../server/invites.js";
import { database } from "../server/db.js";
import { bulkItems } from "../shared/meal-plan.js";

const databaseAvailable = Boolean(process.env.MATRIK_DATABASE_URL && process.env.MATRIK_INVITE_SECRET);
if (databaseAvailable) await database().query("SELECT activate_membership_people()");
test("valda ingredienser går till inventering och skrivs i isolerad PostgreSQL", { skip: !databaseAvailable }, async () => {
  const suffix = crypto.randomUUID();
  const owner = await accountFromGoogle(`test-inventory-${suffix}`, "Testinventerare");
  const household = await createHousehold(owner.id, "Periodtest");
  const recipes = [{ id: "M001", name: "Testrätt", servings: 4, ingredients: [
    { ingredientId: "milk", name: "Mjölk", required: true, quantity: 1, unit: "g", scaling: "Proportionell" },
    { ingredientId: "rice", name: "Ris", required: true, quantity: 2, unit: "g", scaling: "Proportionell" },
  ] }];
  let plan = await postgresMealPlanStore.read(owner.id, household.id);
  const write = async (action) => { plan = await postgresMealPlanStore.update(owner.id, household.id, plan.revision, action, async () => recipes); return plan; };
  for (const date of ["2027-01-02", "2027-01-03", "2028-01-02"]) await write({ type: "add", recipeId: "M001", date });
  const ids = plan.entries.map((entry) => entry.id);
  await write({ type: "generate", mealIds: [ids[2]] });
  const keys = plan.draft.items.map((item) => item.key);
  await write({ type: "generate", mealIds: ids.slice(0, 2), reinventoryScope: "ingredient", ingredientKeys: keys, from: "2027-01-02", to: "2027-01-03", today: "2027-01-02" });
  assert.equal(plan.draft.stage, "inventory");
  assert.equal(bulkItems(plan.draft, "home").length, 2);
  assert.ok(plan.draft.meals[ids[2]], "framtida aktivt behov ska ligga kvar");
  await write({ type: "check", id: plan.draft.id, key: keys[0], field: "home", value: true });
  await write({ type: "finalizeInventory", id: plan.draft.id });
  const saved = await postgresMealPlanStore.read(owner.id, household.id);
  assert.equal(saved.draft.stage, "shopping");
  assert.equal(saved.draft.checks[keys[0]].home, true);
  assert.ok(saved.draft.meals[ids[2]]);
});
test("hushåll, medlemskap, engångskod och plan isoleras i PostgreSQL", { skip: !databaseAvailable }, async () => {
  const suffix = crypto.randomUUID();
  const owner = await accountFromGoogle(`test-owner-${suffix}`, "Ägare");
  const member = await accountFromGoogle(`test-member-${suffix}`, "Medlem");
  const outsider = await accountFromGoogle(`test-outsider-${suffix}`, "Utomstående");
  assert.equal((await membershipsFor(owner.id)).length, 0, "registrering skapar inte hushåll");
  await registerAccount(owner.id, "Ägare");
  await registerAccount(member.id, "Medlem");
  await registerAccount(outsider.id, "Utomstående");
  assert.equal((await updateAccountName(owner.id, "Nytt namn")).displayName, "Nytt namn");
  const signedInAgain = await accountFromGoogle(`test-owner-${suffix}`, "Annat förslag");
  assert.equal(signedInAgain.id, owner.id);
  assert.equal(signedInAgain.displayName, "Nytt namn");
  const first = await createHousehold(owner.id, "Test A");
  const second = await createHousehold(member.id, "Test B");
  assert.equal((await renameHousehold(owner.id, first.id, "Test A ändrat")).id, first.id);
  assert.equal((await membershipsFor(owner.id))[0].name, "Test A ändrat");
  await assert.rejects(renameHousehold(outsider.id, first.id, "Otillåtet"), (error) => error.status === 403);
  await renameHousehold(owner.id, first.id, "Test A");
  assert.equal((await membershipsFor(owner.id)).length, 1);
  assert.equal((await membershipsFor(member.id)).length, 1);
  await assert.rejects(postgresMealPlanStore.read(outsider.id, first.id), /åtkomst/);
  await assert.rejects(postgresMealPlanStore.update(outsider.id, first.id, 0,
    { type:"settings", servings:5 }, async () => []), /åtkomst/);
  const invite = await createInvitation(owner.id, first.id, "member", null, "http://127.0.0.1:4173");
  assert.match(invite.code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.ok(!invitationDigest(invite.code).includes(invite.code));
  assert.equal((await previewInvitation(invite.code, member.id, `test-${suffix}`)).householdName, "Test A");
  await assert.rejects(createInvitation(member.id, first.id), /åtkomst|behörighet/);
  const accepted = await acceptInvitation(invite.code, member.id, `test-${suffix}`, false, false);
  await assert.rejects(renameHousehold(member.id, first.id, "Otillåtet"), (error) => error.status === 403);
  assert.equal(accepted.householdId, first.id);
  assert.equal((await membershipsFor(member.id)).length, 2);
  assert.equal((await membershipsFor(member.id)).find((m) => m.householdId === second.id).visible, false);
  await assert.rejects(acceptInvitation(invite.code, outsider.id, `test-${suffix}`), /använts/);
  await assert.rejects(removeMember(outsider.id, first.id, (await membershipsFor(member.id)).find((m) => m.householdId === first.id).id), /åtkomst|behörighet/);
  await setMembershipVisibility(member.id, second.id, true);
  assert.equal((await membershipsFor(member.id)).find((m) => m.householdId === second.id).visible, true);
  const currentRevision = (await postgresMealPlanStore.read(owner.id, first.id)).revision;
  const changed = await postgresMealPlanStore.update(owner.id, first.id, currentRevision,
    { type:"settings", servings:6 }, async () => [], crypto.randomUUID());
  assert.equal(changed.settings.servings, 6);
  assert.equal((await postgresMealPlanStore.read(member.id, first.id)).settings.servings, 6);
  assert.equal((await postgresMealPlanStore.read(member.id, second.id)).settings.servings, 4);
  await assert.rejects(postgresMealPlanStore.update(member.id, first.id, 0,
    { type:"settings", servings:7 }, async () => []), (error) => error.status === 409);
  const personId = crypto.randomUUID();
  await postgresMealPlanStore.update(owner.id, first.id, changed.revision,
    { type:"person", operation:"add", name:"Familjemedlem" }, async () => [], crypto.randomUUID(), [personId]);
  await linkPerson(member.id, first.id, personId);
  const rating = { type:"rating", personId, recipeId:"M001", stars:5, comment:"Bra" };
  const recipes = [{id:"M001",name:"Testrecept",ingredients:[]}];
  const linkedRevision = (await postgresMealPlanStore.read(member.id, first.id)).revision;
  await assert.rejects(postgresMealPlanStore.update(owner.id, first.id, linkedRevision, rating, async () => recipes),
    /kontoinnehavaren/);
  await postgresMealPlanStore.update(member.id, first.id, linkedRevision, rating, async () => recipes);
  assert.equal((await postgresMealPlanStore.read(owner.id, first.id)).ratings[0].personId, personId);
  await assert.rejects(linkPerson(owner.id, first.id, personId), /redan kopplad/);
  await unlinkPerson(member.id, first.id, personId);
  const memberMembership = (await membershipsFor(member.id)).find((m) => m.householdId === first.id);
  await changeMemberRole(owner.id, first.id, memberMembership.id, "owner");
  await leaveHousehold(owner.id, first.id);
  await assert.rejects(postgresMealPlanStore.read(owner.id, first.id), /åtkomst/);
  await assert.rejects(leaveHousehold(member.id, first.id), /sista ägaren/);
  await closeHousehold(member.id, first.id, "Test A");
  assert.equal((await membershipsFor(member.id)).some((m) => m.householdId === first.id), false);
  const revoke = await createInvitation(member.id, second.id, "member", null, "http://127.0.0.1:4173");
  await revokeInvitation(member.id, second.id, revoke.id);
  await assert.rejects(previewInvitation(revoke.code, outsider.id, `test-${suffix}`), /återkallats/);
  assert.equal(invitationCode().length, 6);
});

test("samtidiga försök kan inte använda samma inbjudan två gånger", { skip: !databaseAvailable }, async () => {
  const suffix = crypto.randomUUID();
  const owner = await accountFromGoogle(`test-race-owner-${suffix}`, "Ägare");
  const a = await accountFromGoogle(`test-race-a-${suffix}`, "A");
  const b = await accountFromGoogle(`test-race-b-${suffix}`, "B");
  const household = await createHousehold(owner.id, "Samtidighet");
  const invite = await createInvitation(owner.id, household.id, "member", null, "http://127.0.0.1:4173");
  const outcomes = await Promise.allSettled([
    acceptInvitation(invite.code, a.id, `test-a-${suffix}`),
    acceptInvitation(invite.code, b.id, `test-b-${suffix}`),
  ]);
  assert.equal(outcomes.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter((item) => item.status === "rejected").length, 1);
  const revision = (await postgresMealPlanStore.read(owner.id, household.id)).revision;
  const changes = await Promise.allSettled([
    postgresMealPlanStore.update(owner.id, household.id, revision, {type:"settings",servings:5}, async () => []),
    postgresMealPlanStore.update(owner.id, household.id, revision, {type:"settings",servings:6}, async () => []),
  ]);
  assert.equal(changes.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(changes.filter((item) => item.status === "rejected" && item.reason.status === 409).length, 1);
  const expired = await createInvitation(owner.id, household.id, "member", null, "http://127.0.0.1:4173");
  await database().query("UPDATE invites SET created_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE id=$1", [expired.id]);
  await assert.rejects(previewInvitation(expired.code, a.id, `expiry-${suffix}`), (error) => error.status === 410);
  const ip = `limit-${suffix}`;
  for (let attempt=0; attempt<10; attempt++)
    await assert.rejects(previewInvitation("AAAAAA", a.id, ip), (error) => error.status === 404);
  await assert.rejects(previewInvitation("AAAAAA", a.id, ip), (error) => error.status === 429);
});

test("befintlig medlem kan inte förbruka en inbjudan eller ändra sin roll, även samtidigt", { skip: !databaseAvailable }, async () => {
  const suffix = crypto.randomUUID();
  const owner = await accountFromGoogle(`test-existing-owner-${suffix}`, "Ägare");
  const other = await accountFromGoogle(`test-existing-other-${suffix}`, "Annan");
  const household = await createHousehold(owner.id, "Redan medlem");
  const invite = await createInvitation(owner.id, household.id, "member", null, "http://127.0.0.1:4173");
  const preview = await previewInvitation(invite.code, owner.id, `existing-preview-${suffix}`);
  assert.equal(preview.householdId, household.id);
  assert.equal(preview.alreadyMember, true);
  assert.equal((await previewInvitation(invite.code, other.id, `other-preview-${suffix}`)).alreadyMember, false);

  const outcomes = await Promise.allSettled(Array.from({ length: 3 }, (_, index) =>
    acceptInvitation(invite.code, owner.id, `existing-accept-${suffix}-${index}`, false, false)));
  assert.equal(outcomes.filter((item) => item.status === "fulfilled").length, 0);
  assert.ok(outcomes.every((item) => item.reason.status === 409));
  const membership = await database().query(
    "SELECT role, visible FROM memberships WHERE account_id=$1 AND household_id=$2 AND left_at IS NULL",
    [owner.id, household.id]);
  assert.equal(membership.rowCount, 1);
  assert.deepEqual(membership.rows[0], { role: "owner", visible: true });
  const invitation = await database().query("SELECT used_at, used_by FROM invites WHERE id=$1", [invite.id]);
  assert.equal(invitation.rows[0].used_at, null);
  assert.equal(invitation.rows[0].used_by, null);

  const accepted = await acceptInvitation(invite.code, other.id, `other-accept-${suffix}`);
  assert.equal(accepted.householdId, household.id);
  assert.equal((await membershipsFor(other.id)).find((item) => item.householdId === household.id).role, "member");
  assert.equal((await membershipsFor(owner.id)).find((item) => item.householdId === household.id).role, "owner");
});

test("två samtidiga koder till samma hushåll ger ett medlemskap och sparar den andra koden", { skip: !databaseAvailable }, async () => {
  const suffix = crypto.randomUUID();
  const owner = await accountFromGoogle(`test-two-codes-owner-${suffix}`, "Ägare");
  const member = await accountFromGoogle(`test-two-codes-member-${suffix}`, "Medlem");
  const household = await createHousehold(owner.id, "Två koder");
  const first = await createInvitation(owner.id, household.id, "member", null, "http://127.0.0.1:4173");
  const second = await createInvitation(owner.id, household.id, "owner", null, "http://127.0.0.1:4173");
  const outcomes = await Promise.allSettled([
    acceptInvitation(first.code, member.id, `two-codes-${suffix}`),
    acceptInvitation(second.code, member.id, `two-codes-${suffix}`),
  ]);
  assert.equal(outcomes.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter((item) => item.status === "rejected" && item.reason.status === 409).length, 1);
  assert.equal((await membershipsFor(member.id)).filter((item) => item.householdId === household.id).length, 1);
  const { rows } = await database().query("SELECT id, used_at FROM invites WHERE id=ANY($1)", [[first.id, second.id]]);
  assert.equal(rows.filter((item) => item.used_at !== null).length, 1);
  assert.equal(rows.filter((item) => item.used_at === null).length, 1);
});

test("konton får varsin person och valda kopplingar kan ångras utan att omdömen försvinner", { skip: !databaseAvailable }, async () => {
  const suffix = crypto.randomUUID();
  const owner = await accountFromGoogle(`people-owner-${suffix}`, "Ägare");
  const first = await accountFromGoogle(`people-first-${suffix}`, "Samma namn");
  const second = await accountFromGoogle(`people-second-${suffix}`, "Samma namn");
  const h = await createHousehold(owner.id, "Personmodell");
  const invite = await createInvitation(owner.id, h.id, "member", null, "http://127.0.0.1:4173");
  const race = await Promise.allSettled([acceptInvitation(invite.code, first.id, `one-${suffix}`), acceptInvitation(invite.code, first.id, `two-${suffix}`)]);
  assert.equal(race.filter(x => x.status === "fulfilled").length, 1);
  const invite2 = await createInvitation(owner.id, h.id, "member", null, "http://127.0.0.1:4173");
  await acceptInvitation(invite2.code, second.id, `three-${suffix}`);
  const links = await database().query("SELECT account_id,person_id,origin FROM person_account_links WHERE household_id=$1 AND revoked_at IS NULL", [h.id]);
  assert.equal(links.rowCount, 3);
  const automatic = links.rows.find(x => x.account_id === first.id);
  assert.notEqual(automatic.person_id, links.rows.find(x => x.account_id === second.id).person_id);
  await assert.rejects(unlinkPerson(first.id, h.id, automatic.person_id), e => e.status === 409);
  const recipes = [{id:"M001",name:"Testrecept",ingredients:[]}];
  let plan = await postgresMealPlanStore.read(first.id, h.id);
  plan = await postgresMealPlanStore.update(first.id, h.id, plan.revision, {type:"rating",personId:automatic.person_id,recipeId:"M001",stars:4,comment:"Eget"}, async () => recipes);
  const selected = crypto.randomUUID();
  plan = await postgresMealPlanStore.update(owner.id, h.id, plan.revision, {type:"person",operation:"add",name:"Fristående"}, async () => [], null, [selected]);
  plan = await postgresMealPlanStore.update(owner.id, h.id, plan.revision, {type:"rating",personId:selected,recipeId:"M001",stars:3,comment:"Tidigare"}, async () => recipes);
  await linkPerson(first.id, h.id, selected);
  plan = await postgresMealPlanStore.read(first.id, h.id);
  await assert.rejects(postgresMealPlanStore.update(owner.id, h.id, plan.revision, {type:"rating",personId:selected,recipeId:"M001",stars:2}, async () => recipes), e => e.status === 403);
  plan = await postgresMealPlanStore.update(first.id, h.id, plan.revision, {type:"rating",personId:selected,recipeId:"M001",stars:5,comment:"Ny"}, async () => recipes);
  await unlinkPerson(first.id, h.id, selected);
  plan = await postgresMealPlanStore.read(first.id, h.id);
  assert.equal(plan.ratings.find(x => x.personId === selected).stars, 5);
  assert.equal(plan.ratingHistory.find(x => x.personId === selected).stars, 3);
  assert.equal(plan.ratings.find(x => x.personId === automatic.person_id).stars, 4);
  const replacement = await database().query("SELECT person_id,origin FROM person_account_links WHERE account_id=$1 AND household_id=$2 AND revoked_at IS NULL", [first.id,h.id]);
  assert.equal(replacement.rows[0].origin, "automatic");
  assert.notEqual(replacement.rows[0].person_id, selected);
  assert.ok(plan.people.some(p => p.id === selected && !p.archivedAt));
  await assert.rejects(postgresMealPlanStore.update(first.id,h.id,plan.revision,{type:"person",operation:"archive",id:replacement.rows[0].person_id},async()=>[]), e=>e.status===409);
  const ownerRoster = await (await import('../server/households.js')).householdPeople(owner.id,h.id);
  const memberRoster = await (await import('../server/households.js')).householdPeople(first.id,h.id);
  assert.ok(ownerRoster.people.find(p => p.linkedAccountId === first.id).joinedAt);
  assert.equal(memberRoster.people.find(p => p.linkedAccountId === owner.id).joinedAt,null);
  const membership = (await membershipsFor(first.id)).find(x => x.householdId === h.id);
  await removeMember(owner.id,h.id,membership.id);
  const saved = await postgresMealPlanStore.read(owner.id,h.id);
  assert.equal(saved.ratings.find(x => x.personId === selected).stars,5);
  assert.equal(saved.ratingHistory.find(x => x.personId === selected).stars,3);
});

test("inbjudan till befintlig person behåller personens tidigare omdömen", {skip: !databaseAvailable}, async () => {
  const suffix = crypto.randomUUID();
  const owner = await accountFromGoogle(`selected-owner-${suffix}`, "Ägare");
  const guest = await accountFromGoogle(`selected-guest-${suffix}`, "Gäst");
  const h = await createHousehold(owner.id, "Vald person");
  const personId = crypto.randomUUID();
  let plan = await postgresMealPlanStore.read(owner.id,h.id);
  plan = await postgresMealPlanStore.update(owner.id,h.id,plan.revision,{type:'person',operation:'add',name:'Fristående'},async()=>[],null,[personId]);
  plan = await postgresMealPlanStore.update(owner.id,h.id,plan.revision,{type:'rating',personId,recipeId:'M001',stars:4,comment:''},async()=>[{id:'M001',name:'Test',ingredients:[]}]);
  const invitation = await createInvitation(owner.id,h.id,'member',personId,'http://127.0.0.1:4173');
  const result = await acceptInvitation(invitation.code,guest.id,`selected-${suffix}`,true);
  assert.equal(result.linkedPerson,true);
  const link = await database().query('SELECT person_id,origin FROM person_account_links WHERE account_id=$1 AND household_id=$2 AND revoked_at IS NULL',[guest.id,h.id]);
  assert.deepEqual(link.rows[0],{person_id:personId,origin:'selected'});
  await unlinkPerson(guest.id,h.id,personId);
  plan = await postgresMealPlanStore.read(guest.id,h.id);
  assert.equal(plan.ratings.find(x=>x.personId===personId).stars,4);
  assert.ok(plan.people.some(x=>x.id===personId && !x.archivedAt));
});
