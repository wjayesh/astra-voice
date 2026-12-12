// A rotating family of loops. Voice level changes their radius and twist.
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const colors = ['#6b38b9','#c73075','#f75028','#ff9924']
export function animate(canvas, read) {
  let last = -Infinity, level = 0, animation
  const ctx=canvas.getContext('2d')
  function draw(now) {
    animation=requestAnimationFrame(draw)
    if (now-last < (reduced ? 160 : 40)) return
    last = now
    const {amplitude,thinking} = read()
    level += (amplitude-level)*.28
    const t = reduced ? 1 : now*.00052
    ctx.clearRect(0,0,840,840)
    ctx.save()
    ctx.translate(420,420)
    ctx.rotate(-.45+.24*Math.sin(t*.63)+(thinking?t:0))
    const gradient = ctx.createLinearGradient(-240,270,160,-290)
    colors.forEach((color,i)=>gradient.addColorStop(i/3,color))
    ctx.strokeStyle = gradient
    ctx.lineWidth = 1.65
    ctx.globalAlpha = .8
    const scale = 1+.025*Math.sin(t*1.5)+(reduced?0:level*.12)
    ctx.scale(scale,scale)
    const twist = .42*Math.sin(t)+(reduced?0:level*.4)
    for (let i=0;i<115;i++) {
      const u=i/114
      ctx.beginPath()
      for(let j=0;j<=180;j++){
        const a=j*Math.PI/90
        const r=228+67*Math.cos(2*a+u*5.3+twist)+26*Math.sin(3*a-u*4+t)+28*Math.cos(a-t*.75)
        const x=r*Math.cos(a)+55*(u-.5)
        const y=r*Math.sin(a)+42*Math.sin(u*5+t*.7)
        ctx.lineTo(x,y)
      }
      ctx.closePath()
      ctx.stroke()
    }
    ctx.restore()
  }
  animation=requestAnimationFrame(draw)
  return ()=>cancelAnimationFrame(animation)
}
