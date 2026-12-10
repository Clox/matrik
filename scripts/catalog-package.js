import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const safeDigest = value => /^[a-f0-9]{64}$/.test(value);
const safeId = value => /^[A-Za-z0-9_-]+$/.test(value);
async function regularBytes(file) {
  if(!(await fs.lstat(file)).isFile())throw new Error(`Paketfilen är inte en vanlig fil: ${file}`);
  return fs.readFile(file);
}

export async function verifyEditorial(dir) {
  if(JSON.stringify((await fs.readdir(dir)).sort())!==JSON.stringify(["images","manifest.json","recipes.xlsx"]))
    throw new Error("Redaktionellt paket har oväntade filer.");
  const manifest = JSON.parse(await fs.readFile(path.join(dir,"manifest.json"),"utf8"));
  if (!Array.isArray(manifest.files) || manifest.files.length > 20000 || !safeDigest(manifest.workbookSha256))
    throw new Error("Redaktionellt manifest saknar fullständiga kontrollsummor.");
  const workbook = await regularBytes(path.join(dir,"recipes.xlsx"));
  if (workbook.subarray(0,2).toString() !== "PK" || sha(workbook) !== manifest.workbookSha256)
    throw new Error("Redaktionell arbetsbok är skadad.");
  const seen = new Set();
  for (const file of manifest.files) {
    if (!safeId(file.id) || seen.has(file.id) || !/^image\//.test(file.mimeType) || !safeDigest(file.sha256))
      throw new Error("Redaktionellt manifest har ogiltig eller duplicerad originalfil.");
    seen.add(file.id);
    if (sha(await regularBytes(path.join(dir,"images",file.id))) !== file.sha256)
      throw new Error(`Redaktionell originalfil är skadad: ${file.id}`);
  }
  const actual = await fs.readdir(path.join(dir,"images"));
  if (actual.length !== seen.size || actual.some(id => !seen.has(id)))
    throw new Error("Redaktionella originalfiler stämmer inte med manifestet.");
  return { workbookSha256:manifest.workbookSha256, images:seen.size };
}

async function normalizeEditorial(dir) {
  const file=path.join(dir,"manifest.json");
  const manifest=JSON.parse(await fs.readFile(file,"utf8"));
  if (!Array.isArray(manifest.files)) throw new Error("Redaktionellt manifest saknar filförteckning.");
  manifest.formatVersion=1;
  const workbookHash=sha(await regularBytes(path.join(dir,"recipes.xlsx")));
  if(manifest.workbookSha256 && manifest.workbookSha256!==workbookHash)throw new Error("Redaktionell arbetsbok är skadad.");
  manifest.workbookSha256=workbookHash;
  for(const entry of manifest.files) {
    if(!safeId(entry.id)) throw new Error("Ogiltigt redaktionellt fil-ID.");
    const bytes=await regularBytes(path.join(dir,"images",entry.id));
    const digest=sha(bytes);
    if(entry.sha256 && entry.sha256!==digest || entry.md5Checksum && crypto.createHash("md5").update(bytes).digest("hex")!==entry.md5Checksum)
      throw new Error(`Redaktionell originalfil är skadad: ${entry.id}`);
    entry.sha256=digest;
  }
  await fs.writeFile(file,JSON.stringify(manifest,null,2),{mode:0o600});
}

async function publishedImages(dir,catalog) {
  const names=[...new Set(Object.values(catalog.imageIndex||{}).map(entry=>entry.filename))].sort();
  if(names.length>20000 || names.some(name=>!safeDigest(name))) throw new Error("Ogiltigt publicerat bildindex.");
  const result={};
  for(const name of names) result[name]=sha(await regularBytes(path.join(dir,"images",name)));
  return result;
}

export async function verifyPackage(dir) {
  if(JSON.stringify((await fs.readdir(dir)).sort())!==JSON.stringify(["editorial","package.json","published"]))
    throw new Error("Katalogpaketet har oväntade filer.");
  const manifest = JSON.parse(await fs.readFile(path.join(dir,"package.json"),"utf8"));
  if (manifest.formatVersion !== 2 || !safeDigest(manifest.catalogSha256))
    throw new Error("Okänd katalogpaketversion.");
  const published = path.join(dir,"published");
  const allowed=new Set(["catalog.json","images","manifest.json","prices.json","price-measures.json"]);
  if((await fs.readdir(published)).some(name=>!allowed.has(name)))throw new Error("Publicerat paket har oväntade filer.");
  const catalog = JSON.parse(await fs.readFile(path.join(published,"catalog.json"),"utf8"));
  if (sha(Buffer.from(JSON.stringify(catalog.catalog))) !== manifest.catalogSha256)
    throw new Error("Paketets katalog har ändrats.");
  const images=await publishedImages(published,catalog);
  if(JSON.stringify(images)!==JSON.stringify(manifest.publishedImages))throw new Error("Paketets publicerade bilder har ändrats.");
  const editorial = await verifyEditorial(path.join(dir,"editorial"));
  if (editorial.workbookSha256 !== manifest.editorialWorkbookSha256 || editorial.images !== manifest.editorialImages)
    throw new Error("Paketets redaktionella manifest avviker.");
  return { published, editorial: path.join(dir,"editorial"), manifest };
}

export async function exportPackage({ destination, published, editorialSource = null }) {
  const dir = path.resolve(destination);
  await fs.mkdir(dir,{recursive:false,mode:0o700});
  try {
    const sourcePublished=path.resolve(published);
    const catalog=JSON.parse(await regularBytes(path.join(sourcePublished,"catalog.json")));
    const imageNames=Object.keys(await publishedImages(sourcePublished,catalog));
    await fs.mkdir(path.join(dir,"published/images"),{recursive:true,mode:0o700});
    for(const name of ["catalog.json","manifest.json","prices.json","price-measures.json"]) {
      const file=path.join(sourcePublished,name);
      try { await fs.writeFile(path.join(dir,"published",name),await regularBytes(file),{mode:0o600}); }
      catch(error) { if(error.code!=="ENOENT" || name==="catalog.json")throw error; }
    }
    for(const name of imageNames)
      await fs.writeFile(path.join(dir,"published/images",name),await regularBytes(path.join(sourcePublished,"images",name)),{mode:0o600});
    if (editorialSource) {
      const sourceEditorial=path.resolve(editorialSource);
      const rawManifest=JSON.parse(await regularBytes(path.join(sourceEditorial,"manifest.json")));
      if(!Array.isArray(rawManifest.files) || rawManifest.files.length>20000)throw new Error("Ogiltigt redaktionellt manifest.");
      await fs.mkdir(path.join(dir,"editorial/images"),{recursive:true,mode:0o700});
      for(const name of ["recipes.xlsx","manifest.json"])
        await fs.writeFile(path.join(dir,"editorial",name),await regularBytes(path.join(sourceEditorial,name)),{mode:0o600});
      for(const file of rawManifest.files) {
        if(!safeId(file.id))throw new Error("Ogiltigt redaktionellt fil-ID.");
        await fs.writeFile(path.join(dir,"editorial/images",file.id),await regularBytes(path.join(sourceEditorial,"images",file.id)),{mode:0o600});
      }
    } else {
      const { exportEditorial } = await import("./export-editorial.js");
      await exportEditorial(path.join(dir,"editorial"));
    }
    await normalizeEditorial(path.join(dir,"editorial"));
    const editorial = await verifyEditorial(path.join(dir,"editorial"));
    const manifest = { formatVersion:2, createdAt:new Date().toISOString(), catalogSha256:sha(Buffer.from(JSON.stringify(catalog.catalog))),
      publishedImages:await publishedImages(path.join(dir,"published"),catalog),
      editorialWorkbookSha256:editorial.workbookSha256, editorialImages:editorial.images,
      sections:["published","editorial"], excluded:["konton","hushåll","sessioner","OAuth-token","databas"] };
    await fs.writeFile(path.join(dir,"package.json"),JSON.stringify(manifest,null,2),{mode:0o600});
    await verifyPackage(dir);
    return manifest;
  } catch (error) { await fs.rm(dir,{recursive:true,force:true}); throw error; }
}
