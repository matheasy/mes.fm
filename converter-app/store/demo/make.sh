#!/bin/zsh
# the files in the store pictures, from the four scenes of MES Video Editor's demo (Gemini): make.sh (needs ffmpeg and sips; the results are git-ignored)
cd "${0:A:h}"; S=../../../video-app/store/demo/scenes.jpg; F=(ffmpeg -v error -y)
for c in "Lake at sunrise:0:0" "Autumn road:1360:0" "Beach at sunset:0:765" "Camping under the stars:1360:765"; do n=${c%%:*}; r=${c#*:}
	$F -i $S -vf "crop=1360:765:$r,scale=3840:-2:flags=lanczos,noise=alls=9:allf=u" -frames:v 1 "$n.png"; done
sips -s format heic -s formatOptions 88 "Lake at sunrise.png" --out "Lake at sunrise.heic" > /dev/null; sips -s format heic -s formatOptions 88 "Beach at sunset.png" --out "Beach at sunset.heic" > /dev/null
sips -s format tiff "Autumn road.png" --out "Autumn road.tif" > /dev/null; $F -i "Camping under the stars.png" -c:v libx264 -frames:v 1 -f null - ; mv "Camping under the stars.png" "Camping under the stars.png.k"; rm -f "Lake at sunrise.png" "Beach at sunset.png" "Autumn road.png"; mv "Camping under the stars.png.k" "Camping under the stars.png"
$F -loop 1 -i $S -f lavfi -i "sine=330:sample_rate=48000" -t 24 -vf "crop=1360:765:'20*t':0,scale=1920:1080,noise=alls=6:allf=t" -r 30 -c:v h264_videotoolbox -b:v 24M -c:a aac -pix_fmt yuv420p "Road trip.mov"
$F -loop 1 -i $S -f lavfi -i "sine=330:sample_rate=48000" -t 9 -vf "crop=1360:765:'20*t':765,scale=1280:720,noise=alls=6:allf=t" -r 25 -c:v wmv2 -b:v 9M -c:a wmav2 "Old family film.wmv"
$F -f lavfi -i "sine=220:sample_rate=44100" -f lavfi -i "sine=277:sample_rate=44100" -filter_complex amix -t 60 -ac 2 "Guitar evening.wav"
rm -rf t; mkdir t; cp "Beach at sunset.heic" t/; echo Packing list > "t/Packing list.txt"; cp "Lake at sunrise.heic" t/; (cd t; bsdtar --format 7zip -cf ../"Trip.7z" *); rm -rf t
