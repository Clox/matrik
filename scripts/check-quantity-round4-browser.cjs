// Run against an isolated DEV profile. Install dev dependencies and set
// MATRIK_BROWSER_URL, MATRIK_CHROME and MATRIK_BROWSER_OUTPUT as needed.
const { chromium } = require(process.env.MATRIK_PLAYWRIGHT_PATH || "playwright-core");
const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const origin = process.env.MATRIK_BROWSER_URL;
const output = process.env.MATRIK_BROWSER_OUTPUT;
if (!origin || !output || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  throw new Error("Ange en isolerad loopback-adress och en utdatakatalog.");
(async () => {
  await fs.mkdir(output,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.MATRIK_CHROME || "/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
  const results=[], errors=[];
  try {
    const context=await browser.newContext({viewport:{width:1440,height:950},deviceScaleFactor:2});
    const page=await context.newPage();
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto(origin);
    const login=await page.request.post(origin+"/auth/dev/login",{data:{account:"admin"},headers:{Origin:origin}});
    assert.equal(login.status(),200);
    const status=await (await page.request.get(origin+"/api/status")).json();
    assert.equal(status.devLoginAvailable,true);
    const catalog=await (await page.request.get(origin+"/api/catalog")).json();
    assert.equal(catalog.recipes.length,76);
    const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    async function route(id) {
      await page.evaluate(id=>{history.replaceState({},"","/?recipe="+id);dispatchEvent(new PopStateEvent("popstate"));},id);
      await page.waitForFunction(id=>document.querySelector(".cooking-recipe-heading .eyebrow")?.textContent.endsWith(id),id);
      await frames();
    }
    await page.goto(origin+"/?recipe=M007");
    await page.locator(".cooking-recipe-heading").waitFor();
    for(const lang of ["sv","es"]) {
      await page.evaluate(({id,lang})=>sessionStorage.setItem("matrik.recipe-language."+id,lang),{id:status.accountId,lang});
      await page.reload();
      await page.locator(".cooking-recipe-heading").waitFor();
      await frames();
      for(const recipe of catalog.recipes) {
        if (catalog.recipes.indexOf(recipe) % 10 === 0) console.log(lang, recipe.id);
        await route(recipe.id);
        for(const portions of [3,8]) {
          await page.getByRole("spinbutton",{name:"Portioner"}).fill(String(portions));
          await frames();
          for(const version of ["full","short"]) {
            const button=page.getByRole("button",{name:version==="full"?"Utförlig":"Kort",exact:true});
            if(await button.count()) await button.click();
            await frames();
            const view=await page.evaluate(()=>({
              title:document.querySelector(".cooking-recipe-heading h1")?.textContent,
              ingredients:document.querySelector(".cooking-ingredients")?.innerText,
              instructions:document.querySelector(".cooking-recipe-instructions")?.innerText,
              width:document.documentElement.scrollWidth,
              viewport:innerWidth
            }));
            assert.ok(view.title && view.ingredients && view.instructions,recipe.id+" saknar innehåll");
            assert.ok(view.width<=view.viewport+1,recipe.id+" överflöde");
            assert.ok(!view.ingredients.includes("Referensmått")&&!view.ingredients.includes("Medida de referencia"));
            results.push({id:recipe.id,lang,portions,version,...view});
          }
        }
      }
    }
    await page.evaluate(id=>sessionStorage.setItem("matrik.recipe-language."+id,"sv"),status.accountId);
    await page.goto(origin+"/?recipe=M007");
    await page.locator(".cooking-recipe-heading").waitFor(); await frames();
    const layouts=[];
    for(const [width,height,label] of [[1440,1050,"desktop"],[1024,768,"smal-dator"],[768,1024,"surfplatta"],[390,844,"mobil"],[320,700,"liten-mobil"]]) {
      await page.setViewportSize({width,height}); await frames();
      const layout=await page.evaluate(()=>{
        const a=document.querySelector(".cooking-recipe-ingredients-column").getBoundingClientRect();
        const b=document.querySelector(".cooking-recipe-instructions").getBoundingClientRect();
        return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,sideBySide:Math.abs(a.top-b.top)<2,
          contentWidth:document.querySelector(".cooking-recipe").clientWidth,ingredientsWidth:a.width,instructionsWidth:b.width};
      });
      assert.ok(layout.scrollWidth<=width+1,label);
      assert.equal(layout.sideBySide,layout.contentWidth>=740,label);
      layouts.push({label,...layout});
      if(["desktop","surfplatta","mobil"].includes(label)) {
        await page.locator(".cooking-recipe-content").scrollIntoViewIfNeeded();
        await page.evaluate(()=>window.scrollTo(0,document.querySelector(".cooking-recipe-content").getBoundingClientRect().top+scrollY-16));
        await frames(); await page.screenshot({path:path.join(output,label+".png")});
      }
    }
    assert.deepEqual(errors,[]);
    await fs.writeFile(path.join(output,"webbkontroll.json"),JSON.stringify({states:results.length,layouts,errors},null,2)+"\n");
    if(process.env.MATRIK_BROWSER_TEXT) await fs.writeFile(process.env.MATRIK_BROWSER_TEXT,JSON.stringify(results));
    console.log(JSON.stringify({states:results.length,layouts,errors}));
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
