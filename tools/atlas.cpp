// Original, deterministic texture baker. Run offline from the project root.
// g++ -std=c++17 -O3 tools/atlas.cpp -o .local/atlas -l:libwebp.so.7 && .local/atlas
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <vector>
#include <random>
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
 void save(const char* path){
  uint8_t *webp=nullptr;
  size_t len=WebPEncodeRGBA(data.data(),w,h,4*w,94,&webp);
  FILE *f=fopen(path,"wb");if(!f||!len)abort();
  fwrite(webp,1,len,f);fclose(f);WebPFree(webp);
 }
};
void planet(int id){
 // Unit spheres under a cold key light. Distorted coordinates follow the limb.
 bool ringed=id==2||id==5;
 double radius=300,extent=ringed?2.16:1.32;
 int w=int(2*radius*extent),h=792;
 Canvas img(w,h);
 C tint[]={ {50,193,255},{255,106,38},{208,151,255},{48,146,255},{120,255,231},{255,132,180} };
 for(int j=0;j<h;++j)for(int i=0;i<w;++i){
  double x=(i-w*.5)/radius,y=(j-h*.5)/radius,r=hypot(x,y);
  double z=sqrt(max(0.,1-r*r));
  double l=-.68*x-.55*y+.43*z;
  double u=x/(.78+z)*1.8,v=y/(.78+z)*1.8;
  double glow=exp(-max(0.,r-1)*23);
  C col=tint[id];double alpha=glow*(.21+.68*sat(l+.2));
  double slope=id==2?-.32:.39;
  double rx=(x+y*slope)/sqrt(1+slope*slope), ry=(y-x*slope)/sqrt(1+slope*slope);
  double rr=hypot(rx,ry*(id==2?4.6:6.5));
  if(r<=1){
   double m=fbm(3*u+50*id,3*v);
   double n=fbm(5*u+3*m,5*v+15*id+1.4*m,8,.61);
   double f=fbm(u*24,v*24,6,.64),grain=noise(u*250,v*250);
   double band=v+.29*u;
   double storm=fbm(u*2+1.9*m,band*6+1.4*n,8,.57);
   double lava=0;
   if(id==0||id==4){
    double land=fbm(3*u+1.8*n+42*id,3*v+1.4*m,8,.63)+.1*f;
    double cloud=fbm(u*4+2*storm,v*6+1.1*m,8,.6)+.14*f;
    C sea=mix({5,40,111},{21,206,227},.18+land*1.8+.38*n);
    C ground=mix({11,88,85},{164,213,144},.45+land*.6+f*.9);
    col=mix(sea,ground,smooth((land-.075)*38));
    if(id==4){
      col=mix({3,54,74},{143,255,224},.35+land+f*.53);
      col=mix(col,{232,255,253},sat(land*1.6+.5*grain+.19));
      col=col*(1-.64*exp(-abs(land+n*.17)*52));
    }
    col=mix(col,{234,249,255},smooth((cloud-.04)*2.1)*.92);
    if(id==0&&land>.08&&land<.25&&noise(u*110,v*110)>.65)lava=.8;
   }else if(id==1){
    double rock=fbm(u*4+m*2,v*4+n*2,8,.63);
    lava=sat(1.45-abs(rock+.28*n)*21)*sat(.65+storm*2);
    col=mix({67,22,25},{255,136,54},.5+rock+.55*f+grain*.25);
    col=mix(col,{255,214,129},sat(.5+2*n)*sat(.5+f));
   }else{
    double s=band+.065*storm+.026*n;
    double b=fbm(1.7*u+storm,s*19+20*id,6,.6)+.28*noise(u*3,s*145);
    double t=.46+b*.54+storm*.67+n*.27+.15*f;
    if(id==2)col=mix({71,27,128},{240,156,246},t);
    if(id==3)col=mix({10,32,144},{47,209,255},t);
    if(id==5)col=mix({112,17,68},{255,122,134},t);
    col=mix(col,{254,246,255},smooth((t-.53)*2.1)*.87);
   }
   double sun=pow(sat(l+.13),.66);
   if(ringed&&ry<0&&hypot(rx-.04,(ry+.27*z)*4.6)>1.18&&hypot(rx-.04,(ry+.27*z)*4.6)<1.9)sun*=.5;
   col=col*(.065+.99*sun)+C{3,5,16} + C{255,142,40}*lava;
   col=col+tint[id]*(pow(1-z,2.4)*(.55+sat(l)*1.6))+C{159,212,255}*(pow(1-z,7)*sat(l+.3));
   alpha=1;
  }
  if(ringed&&rr>1.16&&rr<2.1&&(r>=1||ry>0)){
   double a=(.49+.24*noise(0,rr*72)+.14*noise(1,rr*250))*(rr>1.83?.6:1);
   if((rr>1.57&&rr<1.61)||(rr>1.76&&rr<1.81)||rr>2.04)a*=.12;
   if(id==5)a*=.68;
   C rings=mix(tint[id],{255,245,233},.6+.35*noise(rr*33,3));
   if(rx>0&&ry<-.065&&ry>-.29)rings=rings*.44;
   col=mix(col,rings,a/(a+alpha*(1-a)));alpha=a+alpha*(1-a);
  }
  img.pixel(i,j,col,alpha);
 }
 char path[80];snprintf(path,sizeof path,"web/public/world-%d.webp",id);img.save(path);
}
int main(){
 mt19937 rng(90423);
 auto rand01=[&](){return double(rng())/rng.max();};
 for(auto& row:grid)for(double& x:row)x=rand01()*2-1;
 for(int i=0;i<6;++i)planet(i);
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
}
