const media='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const word='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const heading=/^(?:professional summary|summary|(?:professional |work )?experience|(?:technical )?skills|education|certifications?|projects|achievements|awards|competencies|leadership)\s*:?$/i;
const escape = text => text.replace(/[^\u0009\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'')
  .replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));

function crc32(bytes) {
  let crc=0xffffffff;
  for (const byte of bytes) {
    crc^=byte;
    for (let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return (crc^0xffffffff)>>>0;
}

function zip(files) {
  const entries=[], central=[];
  let offset=0, size=0;
  for (const [name,text] of Object.entries(files)) {
    const path=Buffer.from(name), data=Buffer.from(text), checksum=crc32(data);
    const local=Buffer.alloc(30), directory=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(33,12);
    directory.writeUInt32LE(0x02014b50);directory.writeUInt16LE(20,4);directory.writeUInt16LE(20,6);directory.writeUInt16LE(33,14);
    for (const [record,at] of [[local,14],[directory,16]]) {
      record.writeUInt32LE(checksum,at);
      record.writeUInt32LE(data.length,at+4);record.writeUInt32LE(data.length,at+8);
      record.writeUInt16LE(path.length,at+12);
    }
    directory.writeUInt32LE(offset,42);
    entries.push(local,path,data);central.push(directory,path);
    offset+=local.length+path.length+data.length;size+=directory.length+path.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);
  end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...entries,...central,end]);
}

export function resumeDocx(resume) {
  const paragraphs=resume.replace(/\r\n/g,'\n').split('\n').map((line,index)=>{
    const style=index===0||heading.test(line)?'<w:b/>':'';
    return '<w:p><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>'+style+'</w:rPr><w:t xml:space="preserve">'+escape(line)+'</w:t></w:r></w:p>';
  }).join('');
  return {media, bytes:zip({
    '[Content_Types].xml':'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml':'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="'+word+'"><w:body>'+paragraphs+'<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr></w:body></w:document>'
  })};
}
