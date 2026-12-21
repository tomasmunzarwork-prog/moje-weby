// npm run build v této složce. Lokální sestavení nikdy nepatří do publikovaného adresáře.
const {build} = require('esbuild');
const {join,resolve,delimiter} = require('node:path');
const publicDir = resolve(__dirname,'../../zahrada-na-miru');
const local = process.argv[2]==='--local';
const out = local ? resolve(process.argv[3]) : publicDir;
if(local && out===publicDir) throw Error('Pro testování použijte zvláštní adresář.');
const common = {
  nodePaths:process.env.NODE_PATH?.split(delimiter),
  bundle:true, minify:true, legalComments:'eof', charset:'utf8', target:'es2022',
  platform:'browser', loader:{'.html':'text','.sql':'text'},
  define:{__LOCAL__:JSON.stringify(local)},logLevel:'info'
};
(async()=>{
  await build({...common,format:'iife',entryPoints:[join(__dirname,'formular.mjs')],outfile:join(out,'kontakt.js')});
  await build({...common,format:'esm',entryPoints:[join(__dirname,'worker.mjs')],outfile:join(out,'_worker.js')});
  await build({...common,format:'iife',entryPoints:[join(__dirname,'panel.mjs')],outfile:join(out,'admin/sprava.js')});
})().catch(()=>process.exitCode=1);
