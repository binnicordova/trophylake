import math
def rot(pts,ang,cx,cy,s=1.0):
    a=math.radians(ang);c,sn=math.cos(a),math.sin(a)
    return [(cx+s*(x*c-y*sn), cy+s*(x*sn+y*c)) for x,y in pts]
SW='0.8'
def poly(pts,fill):
    return '<polygon fill="%s" stroke="%s" stroke-width="%s" stroke-linejoin="round" points="%s"/>'%(fill,fill,SW,' '.join('%.1f,%.1f'%p for p in pts))
N=(75,2);A=(40,-24);B=(-5,-32);C=(-45,-12);T=(-58,0);D=(-45,14);E=(-5,28);F=(40,22)
Mh=(45,2);Mm=(0,0);Mr=(-45,1)
def fish(cx,cy,ang,s,pal):
    g,g2,g3,sh,cr,cr2,cr3=pal
    fac=[([N,A,Mh],g2),([A,B,Mm,Mh],g),([B,C,Mr,Mm],g3),([C,T,Mr],g2),
         ([N,Mh,F],cr),([Mh,Mm,E,F],cr2),([Mm,Mr,D,E],cr3),([Mr,T,D],cr2),
         ([(-58,0),(-88,-28),(-76,0)],g3),([(-58,0),(-76,0),(-88,28)],cr3),
         ([B,(-24,-54),(22,-29)],sh),([E,(-18,44),(14,26)],sh)]
    out=[poly(rot(p,ang,cx,cy,s),f) for p,f in fac]
    ex,ey=rot([(46,-9)],ang,cx,cy,s)[0]
    out.append('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="#14303A"/>'%(ex,ey,4.2*s))
    return '\n'.join(out)
PAL=('#F2C14E','#FFE08A','#E0A93A','#1C6A74','#FFF7EA','#F3E5CC','#E2CFAF')
def sun(cx,cy,r,water=True,lake='#1C6A74'):
    s='<circle cx="%d" cy="%d" r="%d" fill="#F5913E"/>'%(cx,cy,r)
    if water:
        y=cy+int(r*0.38); hw=math.sqrt(r*r-(y-cy)**2)
        s+='<path fill="%s" d="M%.1f %d A%d %d 0 0 0 %.1f %d Z"/>'%(lake,cx-hw,y,r,r,cx+hw,y)
        # low-poly ripple facets
        s+='<polygon fill="#14303A" opacity=".35" points="%.1f,%d %.1f,%d %.1f,%d"/>'%(cx-hw*0.2,y+1,cx+hw*0.6,y+1,cx+hw*0.15,y+r*0.22)
    return s
def sym(): # 256 canvas, transparent; disc r=84 at (128,134), fish leaps out up-right
    return sun(128,134,84)+'\n'+fish(140,100,-42,0.98,PAL)
def svg(body,vb=256,bg=None,extra=''):
    b='<rect width="%d" height="%d" fill="%s"/>'%(vb,vb,bg) if bg else ''
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d">%s%s%s</svg>\n'%(vb,vb,vb,vb,b,body,extra)
open('a-symbol.svg','w').write(svg(sym()))
# B: trophy cup whose bowl is the lake with sun
cup=('<path fill="#14303A" d="M70 50h116v50a58 58 0 0 1-116 0z"/>'
     '<path fill="#F5913E" d="M70 50h116v38H70z"/><path fill="#1C6A74" d="M70 88h116v12a58 58 0 0 1-116 0z"/>'
     '<path fill="none" stroke="#14303A" stroke-width="14" d="M70 66H44v12a30 30 0 0 0 30 30M186 66h26v12a30 30 0 0 1-30 30"/>'
     '<rect x="120" y="156" width="16" height="36" fill="#14303A"/><rect x="88" y="192" width="80" height="20" rx="6" fill="#14303A"/>')
open('b-symbol.svg','w').write(svg(cup))
# C: hook-circle with T
c=('<circle cx="128" cy="128" r="92" fill="none" stroke="#14303A" stroke-width="20"/>'
   '<rect x="64" y="84" width="128" height="20" fill="#14303A"/><rect x="118" y="84" width="20" height="92" fill="#14303A"/>'
   '<circle cx="128" cy="200" r="18" fill="#F5913E"/>')
open('c-symbol.svg','w').write(svg(c))
# Final symbol (art for master): same as A
open('trophylake-logo.svg','w').write(svg(sym()).replace('<svg ','<svg role="img" ',1).replace('>','><title>Trophy Lake logo</title>',1))
# Store/app icon: full-bleed night bg
def icon(bg='#14303A',scale=1.0,withbg=True):
    # place symbol scaled about centre of 256 canvas
    cx=cy=128
    body='<g transform="translate(%.1f %.1f) scale(%.3f) translate(-128 -134)">%s</g>'%(128,128,scale,sym())
    return svg(body,bg=bg if withbg else None)
open('icon-1024.svg','w').write(icon(scale=1.02))            # full bleed iOS/legacy
open('adaptive-fg.svg','w').write(icon(withbg=False,scale=0.72)) # inside 66% safe circle
open('adaptive-bg.svg','w').write(svg('',bg='#14303A'))
# monochrome
SW='2'
mono=('<circle cx="128" cy="134" r="77" fill="none" stroke="#000" stroke-width="14"/>'
      '<rect x="58" y="160" width="140" height="10" fill="#000"/>'
      +fish(140,100,-42,0.98,('#000',)*7).replace('<circle','<circle display="none"'))
open('adaptive-mono.svg','w').write(svg('<g transform="translate(128 128) scale(0.72) translate(-128 -134)">%s</g>'%mono))
