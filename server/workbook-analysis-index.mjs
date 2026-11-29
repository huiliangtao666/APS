import fs from 'node:fs';
import {Tokenizer,TokenParser,TokenType} from '@streamparser/json';

/** Validate the whole state as tokens, retaining only the root runs value.
 * Reparse its bounded JSON with the native parser so own keys such as
 * __proto__, number rounding and property order match the authoritative file.
 * No decoded import-preview tree or whole-file string is allocated. */
export function readAnalysisRunsFile(file){
 const tokenizer=new Tokenizer({stringBufferSize:64*1024});
 const syntax=new TokenParser({paths:[],keepStack:false});
 // Keep original number lexemes until native parsing of the selected subtree.
 tokenizer.parseNumber=value=>value;
 const punctuation=new Map([[TokenType.LEFT_BRACE,'{'],[TokenType.RIGHT_BRACE,'}'],[TokenType.LEFT_BRACKET,'['],[TokenType.RIGHT_BRACKET,']'],[TokenType.COLON,':'],[TokenType.COMMA,','],[TokenType.TRUE,'true'],[TokenType.FALSE,'false'],[TokenType.NULL,'null']]);
 let depth=0,rootKey,keyExpected=false,valueExpected=false,capturing=false,runs,parts=[],small=[],size=0;
 const append=value=>{small.push(value);size+=value.length;if(size>=64*1024){parts.push(small.join(''));small=[];size=0;}};
 tokenizer.onToken=parsed=>{
  syntax.write(parsed);const {token,value}=parsed;
  if(depth===1&&keyExpected&&token===TokenType.STRING){rootKey=value;keyExpected=false;}
  else if(depth===1&&token===TokenType.COLON)valueExpected=true;
  else if(depth===1&&valueExpected){
   valueExpected=false;
   if(rootKey==='runs'){
    runs=undefined;
    if(token===TokenType.LEFT_BRACKET){capturing=true;parts=[];small=[];size=0;}
   }
  }
  if(capturing)append(token===TokenType.STRING?JSON.stringify(value):token===TokenType.NUMBER?value:punctuation.get(token));
  if(token===TokenType.LEFT_BRACE||token===TokenType.LEFT_BRACKET){depth++;if(depth===1&&token===TokenType.LEFT_BRACE)keyExpected=true;}
  if(token===TokenType.RIGHT_BRACE||token===TokenType.RIGHT_BRACKET){depth--;if(capturing&&depth===1){parts.push(small.join(''));runs=JSON.parse(parts.join(''));capturing=false;parts=[];small=[];size=0;}}
  if(depth===1&&token===TokenType.COMMA)keyExpected=true;
 };
 tokenizer.onEnd=()=>{if(!syntax.isEnded)syntax.end();};
 const fd=fs.openSync(file,'r'),chunk=Buffer.allocUnsafe(64*1024);
 try{let count;while((count=fs.readSync(fd,chunk,0,chunk.length,null))>0)tokenizer.write(chunk.subarray(0,count));if(!tokenizer.isEnded)tokenizer.end();}finally{fs.closeSync(fd);}
 if(!Array.isArray(runs))throw Error('分析运行索引缺失或损坏');
 return {runs};
}
