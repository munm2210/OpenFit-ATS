import {spawn} from 'node:child_process';
import {inflateRawSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';

export function entities(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (full, key) => {
    const known = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
    if (key[0] !== '#') return known[key.toLowerCase()] ?? full;
    const n = /^#x/i.test(key) ? parseInt(key.slice(2),16) : Number(key.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : full;
  });
}
function docx(bytes) {
  let end = bytes.length-22;
  while (end >= Math.max(0,bytes.length-65557) && bytes.readUInt32LE(end)!==0x06054b50) end--;
  if (end < Math.max(0,bytes.length-65557)) throw new Error('Invalid DOCX archive.');
  let cursor = bytes.readUInt32LE(end+16);
  const entries = bytes.readUInt16LE(end+10);
  for (let i=0;i<entries && cursor+46<=end;i++) {
    if (bytes.readUInt32LE(cursor)!==0x02014b50) break;
    const nameLength=bytes.readUInt16LE(cursor+28);
    const name=bytes.toString('utf8',cursor+46,cursor+46+nameLength);
    if (name==='word/document.xml') {
      const size=bytes.readUInt32LE(cursor+20);
      const expected=bytes.readUInt32LE(cursor+24);
      const local=bytes.readUInt32LE(cursor+42);
      const method=bytes.readUInt16LE(cursor+10);
      if (expected>2_000_000 || local+30>cursor || bytes.readUInt32LE(local)!==0x04034b50 || bytes.readUInt16LE(cursor+8)&1) throw new Error('Unsupported DOCX archive.');
      const start=local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28);
      if (start+size>cursor || ![0,8].includes(method)) throw new Error('Invalid DOCX member.');
      const data=bytes.subarray(start,start+size);
      const xml=(method===8?inflateRawSync(data,{maxOutputLength:2_000_000}):data);
      if (xml.length!==expected) throw new Error('Invalid DOCX member size.');
      return entities(xml.toString('utf8').replace(/<\/w:p>/g,'\n').replace(/<w:(?:tab|br)\b[^>]*\/>/g,' ').replace(/<[^>]+>/g,''));
    }
    cursor+=46+nameLength+bytes.readUInt16LE(cursor+30)+bytes.readUInt16LE(cursor+32);
  }
  throw new Error('DOCX document content was not found.');
}

function runPdfParser(command, args, bytes) {
  return new Promise((resolve,reject)=>{
    const process=spawn(command,args,{windowsHide:true,stdio:['pipe','pipe','ignore']});
    const output=[];
    let size=0;
    const timeout=setTimeout(()=>{process.kill(); reject(new Error('PDF parsing timed out.'));},6000);
    process.stdin.on('error',()=>{});
    process.on('error',error=>{clearTimeout(timeout); reject(error);});
    process.stdout.on('data',chunk=>{
      size+=chunk.length;
      if(size>500_000) {process.kill(); reject(new Error('Extracted PDF text exceeds the limit.'));}
      else output.push(chunk);
    });
    process.on('close', code=>{
      clearTimeout(timeout);
      if (code===3) reject(Object.assign(new Error('Python PDF parser is unavailable.'),{code:'PARSER_UNAVAILABLE'}));
      else if (code!==0) reject(new Error('PDF text could not be extracted. Check whether the file is encrypted or damaged.'));
      else resolve(Buffer.concat(output).toString('utf8'));
    });
    process.stdin.end(bytes);
  });
}

async function pdf(bytes) {
  try {
    return await runPdfParser('pdftotext',['-layout','-enc','UTF-8','-','-'],bytes);
  } catch (error) {
    if (error.code!=='ENOENT') throw error;
  }
  const script=fileURLToPath(new URL('./pdf_text.py',import.meta.url));
  for (const command of process.platform==='win32'?['python','py']:['python3','python']) {
    try {
      return await runPdfParser(command,['-E','-P',script],bytes);
    } catch (error) {
      if (!['ENOENT','PARSER_UNAVAILABLE'].includes(error.code)) throw error;
    }
  }
  throw new Error('Install Poppler or run python -m pip install pypdf, then retry. You can also paste the resume text.');
}

export async function extractResume(bytes, name, mime) {
  const ext=name.slice(name.lastIndexOf('.')+1).toLowerCase();
  const known={pdf:['application/pdf'],docx:['application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/zip'],txt:['text/plain']};
  if(!Object.hasOwn(known,ext) || (mime && mime!=='application/octet-stream' && !known[ext].includes(mime))) throw new Error('Select a PDF, DOCX or UTF-8 TXT file.');
  if(!bytes.length || bytes.length>4_000_000) throw new Error('Upload limit is 4 MB.');
  let value;
  if(ext==='pdf' && bytes.subarray(0,5).toString()==='%PDF-') value=await pdf(bytes);
  if(ext==='docx' && bytes.length>=22 && bytes.readUInt32LE(0)===0x04034b50) value=docx(bytes);
  if(ext==='txt' && !bytes.includes(0)) value=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(!value?.trim()) throw new Error('No readable text found. Paste verified text or use OCR on scanned documents first.');
  return {text:value.trim().slice(0,60_000), warning:ext==='txt'?'Review the text before scoring.':'Review reading order, columns and tables before scoring.'};
}
