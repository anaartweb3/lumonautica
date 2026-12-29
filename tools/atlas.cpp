// Original, deterministic texture baker. Run offline from the project root.
// g++ -std=c++17 -O3 tools/atlas.cpp -o .local/atlas -l:libwebp.so.7 && .local/atlas
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <vector>
#include <random>
#include <string>
extern "C" size_t WebPEncodeRGBA(const uint8_t*,int,int,int,float,uint8_t**);
extern "C" void WebPFree(void*);
using namespace std;
struct C {
 double r,g,b;
 C operator+(C a) const{return {r+a.r,g+a.g,b+a.b};}
 C operator*(double k) const{return {r*k,g*k,b*k};}
};
double sat(double n){return clamp(n,0.,1.);}
double smooth(double t){t=sat(t);return t*t*(3-2*t);}
C mix(C a,C b,double n){return a*(1-sat(n))+b*sat(n);}
double grid[1024][1024];
double noise(double x,double y){
 int i=floor(x),j=floor(y);
 double a=smooth(x-i),b=smooth(y-j);
 return ((1-a)*grid[i&1023][j&1023]+a*grid[(i+1)&1023][j&1023])*(1-b)+
 ((1-a)*grid[i&1023][(j+1)&1023]+a*grid[(i+1)&1023][(j+1)&1023])*b;
}
double fbm(double x,double y,int n=7,double d=.54){
 double sum=0,a=.55;
 for(int k=0;k<n;++k){
  sum+=a*noise(x,y);
  double u=x*1.67-y*1.21; y=x*1.21+y*1.67+13.8;x=u;a*=d;
 }
 return sum;
}
struct Canvas{
 int w,h;vector<uint8_t> data;
 Canvas(int x,int y):w(x),h(y),data(x*y*4){}
 void pixel(int x,int y,C color,double alpha=1,bool add=false){
  if(x<0||x>=w||y<0||y>=h)return;
  auto p=&data[4*(y*w+x)];
  int k=0;
  for(double val:{color.r,color.g,color.b}){
    p[k]=clamp(int(val+(add?p[k]:0)),0,255);++k;
  }
  p[3]=sat(alpha)*255;
 }
 // Box-filter the original rendering, weighting translucent ring edges by coverage.
 void stamp(const Canvas& src,int scale,int left=0,int top=0){
  for(int y=0;y<src.h/scale;y++)for(int x=0;x<src.w/scale;x++){
   int a=0;
   C rgb{};
   for(int j=0;j<scale;j++)for(int i=0;i<scale;i++){
    const auto *p=&src.data[4*((y*scale+j)*src.w+x*scale+i)];
    a+=p[3];
    rgb=rgb+C{double(p[0]),double(p[1]),double(p[2])}*p[3];
   }
   if(a)pixel(x+left,y+top,rgb*(1./a),double(a)/(255*scale*scale));
  }
 }
 void save(const char* path,float quality=94){
  uint8_t *webp=nullptr;
  size_t len=WebPEncodeRGBA(data.data(),w,h,4*w,quality,&webp);
  FILE *f=fopen(path,"wb");if(!f||!len)abort();
  fwrite(webp,1,len,f);fclose(f);WebPFree(webp);
 }
};
// The same seamless longitude maps feed the live globe and the static poster.
constexpr double pi=3.141592653589793;
constexpr int width=1024, height=512;
const C tint[]={
 {50,193,255},{174,94,255},{65,255,140},{255,78,173},
 {111,232,255},{255,101,46},{33,165,255},{255,201,87},
 {24,224,255},{113,254,243},{255,132,27}
};
C terrain(int id,double u,double v){
 double m=fbm(3*u+50*id,3*v);
 double n=fbm(5*u+3*m,5*v+15*id+1.4*m,8,.61);
 double f=fbm(u*24,v*24,6,.64),grain=noise(u*145,v*145);
 double storm=fbm(u*2+1.9*m,v*6+1.4*n,8,.57);
 if(id==0||id==7){
  double land=fbm(3*u+1.8*n+42*id,3*v+1.4*m,8,.63)+.1*f;
  double cloud=fbm(u*4+2*storm,v*6+1.1*m,8,.6)+.14*f;
  C sea=mix({5,40,111},{21,206,227},.18+land*1.8+.38*n);
  C ground=mix({11,88,85},{164,213,144},.45+land*.6+f*.9);
  if(id==7){
   sea=mix({65,27,42},{239,140,26},.39+land*1.55+.45*n);
   ground=mix({179,88,10},{255,243,173},.6+f*.75+land*.8);
   if(abs(v+.1*storm)<.09&&grain>.3)ground={255,255,210};
  }
  C col=mix(sea,ground,smooth((land-.075)*38));
  return mix(col,id==7?C{255,249,199}:C{234,249,255},smooth((cloud-.04)*2.1)*.92);
 }
 if(id==1){
  double rock=fbm(u*4+m*2,v*4+n*2,8,.63);
  double lava=sat(1.45-abs(rock+.28*n)*21)*sat(.65+storm*2);
  C col=mix({32,6,95},{169,72,255},.5+rock+.55*f+grain*.25);
  return mix(col,{217,158,255},sat(.5+2*n)*sat(.5+f))+C{178,103,238}*lava;
 }
 if(id==4){
  // Mineral strata fold from coral to ice blue through a broad opal belt.
  double t=.5+.46*sin(4*u-3*v+1.5*m+.9*n+.28*f);
  C col=t<.5?mix({255,61,125},{255,193,50},2*t):mix({60,250,231},{111,53,255},2*t-1);
  col=mix(col,{255,245,249},smooth((.17-abs(t-.46))*5));
  return col*(.85+.22*f+.11*grain);
 }
 if(id==8){
  // Curve's spectrum follows a meandering current over a cobalt ocean.
  // A warped bathymetric grid stays aligned with the current as the globe turns.
  double flow=v+.29*sin(2*u+.78)+.13*sin(4*u-.3)+.038*storm;
  double depth=abs(flow+.12);
  C colors[]={{255,42,18},{255,136,9},{255,237,33},{40,245,78},
              {0,238,238},{0,102,255},{11,31,143},{9,13,60}};
  double t=min(6.999,depth*8.6);
  int band=int(t);
  C current=mix(colors[band],colors[band+1],t-band);
  double tides=fbm(4*u+.55*storm,flow*35+n,6,.58);
  double x=(u+.06*sin(flow*5))*24/pi,y=flow*11;
  double mesh=min(abs(x-round(x)),abs(y-round(y)));
  C sea=current*(.94+.28*tides+.16*f+.1*grain);
  return sea*(.64+.36*smooth(mesh*9))+C{116,233,255}*
    (.47*exp(-abs(depth-.67+.04*tides)*80)+.35*sat(2*tides-.65));
 }
 if(id==9){
  // Faceted ice floes over turquoise water. The second-nearest crystal
  // defines the cracks so highlights follow the edges as the globe rotates.
  double x=u*5.7+.34*m+.06*f,y=v*6.8+.28*n+.05*f;
  double first=10,second=10,face=0;
  for(int j=floor(y)-1;j<=floor(y)+1;j++)for(int i=floor(x)-1;i<=floor(x)+1;i++){
   double dx=x-i-.5-.43*noise(i,j),dy=y-j-.5-.43*noise(i+57,j+21);
   double d=dx*dx+dy*dy;
   if(d<first){
    second=first;first=d;
    face=noise(i+19,j-12)+.4*dx-.2*dy;
   }else second=min(second,d);
  }
  double gap=second-first;
  C water=mix({5,25,74},{4,182,193},.52+.8*storm+.42*f);
  C ice=mix({54,145,192},{225,249,255},.58+.58*face+.22*f+.11*grain);
  C col=mix(water,ice,smooth(.45+1.6*n+.51*m+.34*face)*smooth(gap*16));
  return col+C{152,255,255}*(exp(-gap*29)*sat(.55+face)+.46*exp(-abs(gap-.09)*75));
 }
 if(id==10){
  // Parallel streams pulse across dark basalt, with separate lanes of
  // amber and ivory light and a wider glow around each fast-moving core.
  double flow=v+.12*sin(3*u+.8)+.045*sin(7*u+v)+.024*storm;
  double lane=flow*17,dist=abs(lane-round(lane));
  double speed=noise(round(lane),48);
  double flux=sat(.49+speed*.45+.57*noise(u*3,round(lane))+.08*f);
  C crust=mix({18,9,38},{131,33,12},.36+.7*n+.54*f+.21*grain);
  C light=mix({255,61,6},{255,225,129},sat(speed+.25));
  return crust+C{243,48,1}*(flux*exp(-dist*4.6))+
   light*(2.1*flux*exp(-dist*16))+C{255,249,200}*(sat(flux*4-2.6)*exp(-dist*38));
 }
 if(id==6){
  // Metallic plates and luminous printed traces following the meridians.
  double x=(u+pi)*16/pi,y=(v+pi/2)*16/pi;
  double a=abs(x-round(x)),b=abs(y-round(y));
  double plate=noise(floor(x)+15,floor(y)+25);
  double gap=min(a,b);
  double track=min(abs(a-.085),abs(b-.085));
  double node=hypot(a,b);
  double power=.54+.42*sin(floor(x)*7+floor(y));
  C metal=mix({3,13,51},{21,95,205},.55+.41*plate+.2*f+.15*n);
  return metal*(gap<.052?.28:1)+C{57,219,255}*
    (power*exp(-track*46)+sat(1-node*14)+.56*exp(-gap*14));
 }
 double s=v+.065*storm+.026*n;
 double b=fbm(1.7*u+storm,s*19+20*id,6,.6)+.28*noise(u*3,s*145);
 double t=.46+b*.54+storm*.67+n*.27+.15*f;
 C col=mix({5,65,41},{90,247,116},t);
 if(id==3)col=mix({115,0,80},{255,89,172},t);
 if(id==5)col=mix({103,11,14},{255,112,34},t);
 return mix(col,{254,246,232},smooth((t-.53)*2.1)*.83);
}
// Three columns. All cells include room for rings at the same scale.
constexpr int cellW=432,cellH=264,cols=3,worlds=sizeof(tint)/sizeof(tint[0]);
void planet(int id,Canvas& posters){
 char path[80];
 Canvas map(width,height);
 for(int j=0;j<height;++j)for(int i=0;i<width;++i){
  double u=(i-width*.5)*2*pi/width,v=(j-height*.5)*pi/height;
  C c=terrain(id,u,v);
  if(u>2.3)c=mix(c,terrain(id,u-2*pi,v),smooth((u-2.3)/(pi-2.3)));
  map.pixel(i,j,c);
 }
 snprintf(path,sizeof path,"web/public/surface-%d.webp",id);map.save(path);
 bool ringed=id==2||id==5;
 double radius=300,extent=ringed?2.16:1.32;
 int w=int(2*radius*extent),h=792;
 Canvas img(w,h),front(w,h);
 double slope=id==2?-.32:id==5?.39:id==6?.21:id==8?-.48:id==9?.27:id==10?-.62:-.24;
 for(int j=0;j<h;++j)for(int i=0;i<w;++i){
  double x=(i-w*.5)/radius,y=(j-h*.5)/radius,r=hypot(x,y);
  double z=sqrt(max(0.,1-r*r));
  double l=-.68*x-.55*y+.43*z;
  double glow=exp(-max(0.,r-1)*23);
  C col=tint[id];double alpha=glow*(.21+.68*sat(l+.2));
  double rx=(x+y*slope)/sqrt(1+slope*slope), ry=(y-x*slope)/sqrt(1+slope*slope);
  double rr=hypot(rx,ry*(id==2?4.6:6.5));
  if(r<=1){
   int px=width/2+round(atan2(rx,z)*width/(2*pi));
   int py=clamp(int(height/2+round(asin(clamp(ry,-1.,1.))*height/pi)),0,height-1);
   const auto *c=&map.data[(py*width+px)*4];
   double sun=pow(sat(l+.13),.66);
   double shadow=hypot(rx-.04,(ry+.27*z)*4.6);
   if(ringed&&ry<0&&shadow>1.18&&shadow<1.9)sun*=.5;
   col=C{double(c[0]),double(c[1]),double(c[2])}*(.09+.99*sun)+C{3,5,16};
   col=col+tint[id]*(pow(1-z,2.4)*(.55+sat(l)*1.6))+C{159,212,255}*(pow(1-z,7)*sat(l+.3));
   alpha=1;
  }
  if(ringed&&rr>1.16&&rr<2.1&&(r>=1||ry>0)){
   double a=(.49+.24*noise(0,rr*72)+.14*noise(1,rr*250))*(rr>1.83?.6:1);
   if((rr>1.57&&rr<1.61)||(rr>1.76&&rr<1.81)||rr>2.04)a*=.12;
   if(id==5)a*=.68;
   C rings=mix(tint[id],{255,245,233},.6+.35*noise(rr*33,3));
   if(rx>0&&ry<-.065&&ry>-.29)rings=rings*.44;
   if(r<=1)front.pixel(i,j,rings,a);
   col=mix(col,rings,a/(a+alpha*(1-a)));alpha=a+alpha*(1-a);
  }
  img.pixel(i,j,col,alpha);
 }
 snprintf(path,sizeof path,"web/public/world-%d.webp",id);img.save(path);
 posters.stamp(img,3,(id%cols)*cellW+(cellW-w/3)/2,(id/cols)*cellH);
 if(ringed){snprintf(path,sizeof path,"web/public/rings-%d.webp",id);front.save(path);}
}
int main(int argc,char** argv){
 mt19937 rng(90423);
 auto rand01=[&](){return double(rng())/rng.max();};
 for(auto& row:grid)for(double& x:row)x=rand01()*2-1;
 Canvas posters(cols*cellW,((worlds+cols-1)/cols)*cellH);
 for(int i=0;i<worlds;++i)planet(i,posters);
 posters.save("web/public/first-worlds.webp",84);
 if(argc==2 && string(argv[1])=="--planets")return 0;
 int w=2560,h=1600;Canvas sky(w,h);
 for(int j=0;j<h;++j)for(int i=0;i<w;++i){
  double u=double(i)/w,v=double(j)/h;
  double x=u*5,y=v*3.1;
  double m=fbm(x,y,6),n=fbm(x*1.6+.9*m,y*1.6,6);
  double neb=fbm(1.7*x+.85*n,1.9*y+m,9,.63);
  double lanes=v-.91+u*.88+.20*m+.065*n;
  double band=exp(-lanes*lanes*18);
  double glow=exp(-lanes*lanes*60);
  double dust=sat(.49+neb*.7+m*.3);
  double knots=pow(sat(dust+fbm(x*5+.6*n,y*5+neb,7,.6)*.16),2);
  C hue=mix({24,77,157},{108,47,181},sat(.5+n*.68+.41*sin(6*u-2.5*v)));
  C color=C{3,6,17}+C{8,12,30}*(dust+.4*m)+hue*((.18+band*.83)*knots)
      +C{67,63,118}*(glow*pow(dust,3)) + C{33,36,89}*(.35*band);
  color=color*(.84+.16*rand01());
  sky.pixel(i,j,color);
 }
 for(int i=0;i<14500;++i){
  int x=rand01()*w,y=rand01()*h;
  double t=rand01(),s=.38+pow(t,14)*.8;
  double light=.14+.75*pow(t,4);
  C hue=mix({116,168,250},{255,240,232},rand01())*light;
  int b=t>.988?20:3;
  for(int j=-b;j<=b;++j)for(int k=-b;k<=b;++k){
    double r=hypot(j,k);
    double f=exp(-r*r/(s*s));
    if(b>3)f+=.2*exp(-r*.31)+.17*exp(-(abs(j*k)+r*.25));
    sky.pixel(x+j,y+k,hue*f,1,true);
  }
 }
 sky.save("web/public/deep-sky.webp");
 Canvas backdrop(w/2,h/2);
 backdrop.stamp(sky,2);
 backdrop.save("web/public/first-sky.webp",80);
}
