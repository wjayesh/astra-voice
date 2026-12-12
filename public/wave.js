// Silero and the hold control share a mono, 16 kHz, 16-bit PCM format.
export const maxWaveBytes=32*1024*1024
export const maxSamples=(maxWaveBytes-44)/2

export function validWave(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length<46 ||
      bytes.length>maxWaveBytes || bytes.length%2) return false
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const id=(at,name)=>[...name].every((x,i)=>bytes[at+i]===x.charCodeAt(0))
  const u16=at=>v.getUint16(at,true), u32=at=>v.getUint32(at,true)
  return id(0,'RIFF') && u32(4)===bytes.length-8 && id(8,'WAVEfmt ') &&
    u32(16)===16 && u16(20)===1 && u16(22)===1 && u32(24)===16000 &&
    u32(28)===32000 && u16(32)===2 && u16(34)===16 &&
    id(36,'data') && u32(40)===bytes.length-44
}
