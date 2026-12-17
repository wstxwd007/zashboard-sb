// Offline syntax + local module existence check; not a substitute for vue-tsc/Vite.
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
const root=path.resolve(import.meta.dirname,'..');const src=path.join(root,'src');
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
let files=0,localImports=0;const errors=[];
for(const file of walk(src).filter(f=>/\.(ts|tsx|vue)$/.test(f))){
 let content=fs.readFileSync(file,'utf8'); if(file.endsWith('.vue')) content=[...content.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]).join('\n');
 if(!content.trim())continue; files++; const ast=ts.createSourceFile(file.endsWith('.vue')?file+'.ts':file,content,ts.ScriptTarget.Latest,true);
 for(const diag of ast.parseDiagnostics)errors.push(`${path.relative(root,file)}: ${ts.flattenDiagnosticMessageText(diag.messageText,' ')}`);
 const check=spec=>{if(!spec.startsWith('.')&&!spec.startsWith('@/'))return;localImports++;const base=spec.startsWith('@/')?path.join(src,spec.slice(2)):path.resolve(path.dirname(file),spec);if(![base,...['.ts','.tsx','.vue','.js','.json','.css','.svg','.png','.webp'].map(ext=>base+ext),...['index.ts','index.tsx','index.js','index.d.ts'].map(x=>path.join(base,x))].some(x=>fs.existsSync(x)&&fs.statSync(x).isFile()))errors.push(`${path.relative(root,file)}: unresolved ${spec}`);};
 function visit(n){if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteralLike(n.moduleSpecifier))check(n.moduleSpecifier.text);if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword&&n.arguments[0]&&ts.isStringLiteralLike(n.arguments[0]))check(n.arguments[0].text);ts.forEachChild(n,visit);}visit(ast);
}
console.log(JSON.stringify({files,localImports,errors},null,2));if(errors.length)process.exitCode=1;
