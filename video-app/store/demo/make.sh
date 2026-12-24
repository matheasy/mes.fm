#!/bin/zsh
# make.sh <folder>: the demo clips of the store pictures: four travel scenes (scenes.jpg, made with Gemini for this app) as moving 1280x720 clips, and a small tune
set -e; D=${0:A:h}; O=$1; mkdir -p $O; n=0
for c in "Lake sunrise:0:0" "Autumn road:1360:0" "Beach at sunset:0:765" "Camping under the stars:1360:765"; do
	p=(${(s.:.)c}); [[ $n = 1 || $n = 3 ]] && z="1.22-0.0009*on" || z="1+0.0009*on"
	ffmpeg -v error -y -loop 1 -i $D/scenes.jpg -f lavfi -i "sine=f=$((180+n*40)):r=48000,volume=0.02" -t 8 -vf "crop=1360:765:$p[2]:$p[3],scale=2560:1440,zoompan=z='$z':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=240:s=1280x720:fps=30" -c:v libx264 -crf 20 -preset fast -pix_fmt yuv420p -c:a aac -shortest "$O/$p[1].mp4" &
	n=$((n+1))
done; wait
python3 - "$O/Acoustic morning.wav" <<'P'
import sys,wave,array,math
r=22050;N=r*30;a=array.array('h',[0])*N;T=[220,261.6,329.6,440,174.6,220,261.6,349.2,261.6,329.6,392,523.2,196,246.9,293.7,392];b=[0.0]*N
for k in range(75):
    f=T[(k//8*4+(k%8 if k%8<4 else 7-k%8))%16];s=int(k*.4*r)
    for i in range(min(int(1.6*r),N-s)):
        t=i/r;b[s+i]+=math.exp(-2.6*t)*(math.sin(6.283*f*t)+.4*math.sin(12.566*f*t)+.2*math.sin(18.85*f*t))*(.5+.5*((k%8)==0))
m=max(map(abs,b))
for i,x in enumerate(b): a[i]=int(x/m*24000)
w=wave.open(sys.argv[1],'wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(r);w.writeframes(a.tobytes())
P
