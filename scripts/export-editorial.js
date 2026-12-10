import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { google } from "googleapis";
import { authClient } from "../server/google.js";

export async function exportEditorial(destination) {
  const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (!spreadsheetId || !folderId) throw new Error("Sheet- och Drive-ID krävs för komplett redaktionell backup.");
  const drive = google.drive({ version:"v3", auth:authClient() });
  await fs.mkdir(path.join(destination,"images"),{recursive:true,mode:0o700});
  const exported = await drive.files.export({fileId:spreadsheetId,
    mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},
    {responseType:"arraybuffer"});
  const workbook = Buffer.from(exported.data);
  await fs.writeFile(path.join(destination,"recipes.xlsx"),workbook,{mode:0o600});
  let pageToken;
  const files=[];
  do {
    const page=await drive.files.list({q:`'${folderId}' in parents and trashed = false`,
      fields:"nextPageToken,files(id,name,mimeType,modifiedTime,md5Checksum,size)",pageSize:1000,pageToken});
    files.push(...(page.data.files||[]));
    pageToken=page.data.nextPageToken;
  } while(pageToken);
  for (const file of files) {
    if(!/^[A-Za-z0-9_-]+$/.test(file.id)) throw new Error("Ogiltigt Drive-fil-ID i backup.");
    if (!/^image\//.test(file.mimeType))
      throw new Error(`Redaktionell fil ${file.id} är inte en bild och kräver särskild export.`);
    const result=await drive.files.get({fileId:file.id,alt:"media"},{responseType:"arraybuffer"});
    const bytes=Buffer.from(result.data);
    if(file.md5Checksum && crypto.createHash("md5").update(bytes).digest("hex")!==file.md5Checksum)
      throw new Error(`Bildens kontrollsumma avviker: ${file.id}`);
    await fs.writeFile(path.join(destination,"images",file.id),bytes,{mode:0o600});
    file.sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  }
  await fs.writeFile(path.join(destination,"manifest.json"),JSON.stringify({formatVersion:1,spreadsheetId,folderId,
    workbookSha256:crypto.createHash("sha256").update(workbook).digest("hex"),files},null,2),{mode:0o600});
  return {images:files.length};
}
