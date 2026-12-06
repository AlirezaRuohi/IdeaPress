export const rasterTypes = {'image/webp':'webp','image/jpeg':'jpg','image/png':'png','image/gif':'gif'};
const invalid = () => Object.assign(Error('Invalid or unsupported raster image.'),{status:415,code:'INVALID_RASTER'});
const animation = () => Object.assign(Error('Animated images are not supported in native transfer.'),{status:415,code:'ANIMATED_IMAGE'});

export function inspectRaster(b) {
  let mime,width,height;
  if(b.length<16)throw invalid();
  if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) {
    mime='image/png';
    if(b.length<33||b.readUInt32BE(8)!==13||b.toString('ascii',12,16)!=='IHDR')throw invalid();
    width=b.readUInt32BE(16);height=b.readUInt32BE(20);
    let offset=8,ended=false;
    while(offset+12<=b.length){
      const length=b.readUInt32BE(offset),type=b.toString('ascii',offset+4,offset+8);
      offset+=12+length;if(offset>b.length)throw invalid();
      if(type==='acTL')throw animation();
      if(type==='IEND'){ended=length===0;break;}
    }
    if(!ended||offset!==b.length)throw invalid();
  } else if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP') {
    mime='image/webp';
    if(b.readUInt32LE(4)+8!==b.length)throw invalid();
    let offset=12,seen=false,canvas=null;
    while(offset+8<=b.length){
      const type=b.toString('ascii',offset,offset+4),length=b.readUInt32LE(offset+4),start=offset+8;
      offset=start+length+(length%2);
      if(offset>b.length)throw invalid();
      if(type==='ANIM'||type==='ANMF'||type==='VP8X'&&b[start]&2)throw animation();
      if(type==='VP8X'){
        if(length!==10||canvas)throw invalid();
        canvas=[1+b.readUIntLE(start+4,3),1+b.readUIntLE(start+7,3)];
      }
      if(type==='VP8 '&&length>=10&&b.subarray(start+3,start+6).equals(Buffer.from([157,1,42]))) {
        if(seen)throw invalid();
        width=b.readUInt16LE(start+6)&0x3fff;height=b.readUInt16LE(start+8)&0x3fff;seen=true;
      } else if(type==='VP8L'&&length>=5&&b[start]===0x2f) {
        if(seen)throw invalid();
        const bits=b.readUInt32LE(start+1);width=1+(bits&0x3fff);height=1+((bits>>>14)&0x3fff);seen=true;
      }
    }
    if(!seen||offset!==b.length||canvas&&(canvas[0]!==width||canvas[1]!==height))throw invalid();
  } else if(/^GIF8[79]a$/.test(b.toString('ascii',0,6))) {
    mime='image/gif';width=b.readUInt16LE(6);height=b.readUInt16LE(8);
    let offset=13+(b[10]&128?3*(2<<(b[10]&7)):0),frames=0,ended=false;
    while(offset<b.length){
      const marker=b[offset++];
      if(marker===0x3b){ended=true;break;}
      if(marker===0x2c){
        if(++frames>1)throw animation();
        if(offset+10>b.length||b.readUInt16LE(offset)+b.readUInt16LE(offset+4)>width||
          b.readUInt16LE(offset+2)+b.readUInt16LE(offset+6)>height)throw invalid();
        const flags=b[offset+8];offset+=10+(flags&128?3*(2<<(flags&7)):0);
      } else if(marker===0x21)offset++;
      else throw invalid();
      while(offset<b.length&&b[offset])offset+=1+b[offset];
      offset++;
    }
    if(!ended||!frames||offset!==b.length)throw invalid();
  } else if(b[0]===255&&b[1]===216&&b.readUInt16BE(b.length-2)===0xffd9) {
    mime='image/jpeg';
    for(let offset=2;offset+4<b.length;){
      if(b[offset++]!==255)throw invalid();
      while(b[offset]===255)offset++;
      const marker=b[offset++],length=b.readUInt16BE(offset);
      if(length<2||offset+length>b.length||marker===0xda||marker===0xd9)break;
      if([0xc0,0xc1,0xc2].includes(marker)&&length>=8){
        height=b.readUInt16BE(offset+3);width=b.readUInt16BE(offset+5);break;
      }
      offset+=length;
    }
  }
  if(!mime||!width||!height)throw invalid();
  if(width>8192||height>8192||width*height>20_000_000)
    throw Object.assign(Error('Image dimensions exceed 8192 pixels per side or 20 megapixels.'),{status:413,code:'IMAGE_DIMENSIONS'});
  return {mime_type:mime,width,height};
}
