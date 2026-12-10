# Detecta el sello verde «IVA 0%» de la lista Emmsa en páginas renderizadas (pdftoppm -r 50).
# Uso: python3 sellos_iva0_detectar.py "carpeta/*.png"  → página, número de sellos y posiciones.
from PIL import Image;import glob,numpy as np,sys
def comps(m):
  H,W=m.shape;seen=np.zeros_like(m);out=[]
  ys,xs=np.nonzero(m)
  for y0,x0 in zip(ys,xs):
    if seen[y0,x0]:continue
    st=[(y0,x0)];seen[y0,x0]=1;pts=[]
    while st:
      y,x=st.pop();pts.append((y,x))
      for dy in(-2,-1,0,1,2):
       for dx in(-2,-1,0,1,2):
        a,b=y+dy,x+dx
        if 0<=a<H and 0<=b<W and m[a,b] and not seen[a,b]:seen[a,b]=1;st.append((a,b))
    p=np.array(pts);out.append((p[:,1].min(),p[:,0].min(),p[:,1].max()-p[:,1].min()+1,p[:,0].max()-p[:,0].min()+1,len(pts)))
  return out
res={}
for f in sorted(glob.glob(sys.argv[1])):
  a=np.asarray(Image.open(f).convert('RGB')).astype(float)
  t=1-a[:,:,0]/255
  m=(t>0.3)&(abs(a[:,:,1]-(255-79*t))<14)&(abs(a[:,:,2]-(255-175*t))<14)
  bs=[(int(x),int(y),int(w),int(h),n) for x,y,w,h,n in comps(m) if 9<=h<=20 and 9<=w<=20 and 0.75<w/h<1.33 and n>=25]
  if bs: print(f,len(bs),bs)
