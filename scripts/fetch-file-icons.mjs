import { mkdir, writeFile } from "node:fs/promises";
const source =
  "https://raw.githubusercontent.com/microsoft/fluentui/master/packages/react-file-type-icons/src/initializeFileTypeIcons.tsx";
const codeResponse = await fetch(source);
if (!codeResponse.ok)
  throw new Error("Microsoft file-icon source could not be read.");
const code = await codeResponse.text();
const cdnSource = await (
  await fetch(
    "https://raw.githubusercontent.com/microsoft/fluentui/master/packages/style-utilities/src/cdn.ts",
  )
).text();
const cdn = cdnSource.match(/https:\/\/[^'"\s;]+/)?.[0];
const base = cdn ? `${cdn}/assets/item-types/` : null;
if (!base)
  throw new Error("Microsoft file-icon asset base could not be resolved.");
await mkdir("public/file-icons", { recursive: true });
const icons = [
  "pdf",
  "docx",
  "pptx",
  "xlsx",
  "video",
  "photo",
  "txt",
  "code",
  "genericfile",
  "csv",
];
for (const name of icons) {
  const url = `${base}48/${name}.svg`;
  const response = await fetch(url);
  if (!response.ok) {
    console.log(`${name}: unavailable (${response.status})`);
    continue;
  }
  const svg = await response.text();
  if (
    !svg.includes("<svg") ||
    /<script|<foreignObject|\son[a-z]+\s*=/i.test(svg)
  )
    throw new Error("Unexpected icon content.");
  await writeFile(`public/file-icons/${name}.svg`, svg);
  console.log(`Saved official file-format icon: ${name}`);
}
const agreement = await fetch(
  "https://res-1.cdn.office.net/files/fabric/assets/microsoft_fabric_assets_license_agreement_may_2019.pdf",
);
if (agreement.ok)
  await writeFile(
    "public/file-icons/Microsoft-Fabric-Assets-License.pdf",
    new Uint8Array(await agreement.arrayBuffer()),
  );
await writeFile(
  "public/file-icons/NOTICE.txt",
  `Microsoft Fluent file type icons. Copyright Microsoft Corporation.\nSource: ${base}\nUsed solely to identify matching file formats in the OpenLearn file experience.\nMicrosoft Fabric Assets License Agreement: https://res-1.cdn.office.net/files/fabric/assets/microsoft_fabric_assets_license_agreement_may_2019.pdf\nThe Microsoft Word, PowerPoint, Excel, and PDF format icons do not imply sponsorship.\n`,
);
