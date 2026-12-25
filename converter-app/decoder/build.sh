#!/bin/zsh
# build.sh <work folder> : makes decoder/mesdec.js + mesdec.wasm from FFmpeg's own source, without any GPL or non-free part (LGPL 2.1 or later).
# Needs emsdk in <work folder>/emsdk (git clone https://github.com/emscripten-core/emsdk; ./emsdk install 4 or later; ./emsdk activate).
# Anybody may change FFmpeg or mesdec.c, run this and put the two files in the place of the ones in the app (LGPL section 6).
set -e; HERE="${0:A:h}"; W=${1:?work folder}; V=9.0.3; cd $W; source emsdk/emsdk_env.sh > /dev/null 2>&1
[[ -f ffmpeg-$V.tar.xz ]] || curl -fsSLO https://ffmpeg.org/releases/ffmpeg-$V.tar.xz
[[ -d ffmpeg-$V ]] || tar xf ffmpeg-$V.tar.xz
DEMUX=avi,asf,flv,live_flv,mpegps,mpegts,mpegvideo,m4v,h264,hevc,mjpeg,mov,matroska,rm,dv,ogg,wav,w64,aiff,au,caf,amr,amrnb,amrwb,ac3,eac3,dts,dtshd,truehd,mp3,aac,flac,ape,wv,tta,mpc,mpc8,gif,mxf,gxf,wtv,voc,ivf,nut,vc1,vc1t,h261,h263,smjpeg,nsv,r3d,qcp,xwma,oma,act,aea,image_tiff_pipe,image_psd_pipe,image_bmp_pipe,image_dds_pipe,image_j2k_pipe,image_jpegls_pipe,image_pcx_pipe,image_pgm_pipe,image_pgmyuv_pipe,image_pbm_pipe,image_ppm_pipe,image_pam_pipe,image_pfm_pipe,image_exr_pipe,image_hdr_pipe,image_qoi_pipe,image_sgi_pipe,image_sunrast_pipe,image_xbm_pipe,image_xpm_pipe,image_xwd_pipe,image_pictor_pipe,image_webp_pipe,image_jpeg_pipe,image_png_pipe,image2,image2pipe,ico
VDEC=mpeg4,msmpeg4v1,msmpeg4v2,msmpeg4v3,wmv1,wmv2,wmv3,vc1,mss1,mss2,mts2,mpeg1video,mpeg2video,h261,h263,h263i,h263p,flv,vp6,vp6f,vp6a,vp5,vp3,theora,vp8,vp9,h264,hevc,mjpeg,mjpegb,svq1,svq3,cinepak,indeo2,indeo3,indeo4,indeo5,rv10,rv20,rv30,rv40,dvvideo,prores,dnxhd,cfhd,huffyuv,hymt,ffvhuff,ffv1,utvideo,lagarith,magicyuv,msvideo1,msrle,rawvideo,qtrle,rpza,smc,gif,png,apng,bmp,tscc,tscc2,flashsv,flashsv2,zmbv,fraps,asv1,asv2,v210,v410,r210,yuv4,qdraw,eightbps,truemotion1,truemotion2,cllc,cyuv,aic,g2m,amv,webp,tiff,psd,targa,dds,jpeg2000,jpegls,pcx,pgm,pgmyuv,pbm,ppm,pam,pfm,exr,hdr,qoi,sgi,sunrast,xbm,xpm,xwd,pictor
ADEC=mp1,mp2,mp3,mp3on4,mp3adu,aac,aac_latm,ac3,eac3,dca,truehd,mlp,wmav1,wmav2,wmapro,wmalossless,wmavoice,cook,ra_144,ra_288,ralf,sipr,atrac1,atrac3,atrac3p,atrac9,amrnb,amrwb,alac,als,flac,vorbis,opus,ape,wavpack,tta,tak,mpc7,mpc8,nellymoser,gsm,gsm_ms,qdm2,qdmc,mace3,mace6,speex,qcelp,evrc,truespeech,imc,iac,shorten,g723_1,g729,on2avc,interplay_dpcm,roq_dpcm,sol_dpcm,xan_dpcm
mkdir -p build && cd build
if [[ ! -f lib/libavcodec.a || $HERE/build.sh -nt lib/libavcodec.a ]]; then
	ALLPCM=$(cd ../ffmpeg-$V && grep -oE 'extern const FFCodec ff_(pcm|adpcm)_[a-z0-9_]+_decoder' libavcodec/allcodecs.c | sed -E 's/.*ff_(.*)_decoder/\1/' | tr '\n' ',')
	../ffmpeg-$V/configure --prefix=$PWD --target-os=none --arch=x86_32 --enable-cross-compile --cc=emcc --cxx=em++ --ar=emar --ranlib=emranlib --nm=emnm --objcc=emcc --dep-cc=emcc \
		--disable-asm --disable-inline-asm --disable-stripping --disable-programs --disable-doc --disable-debug --disable-runtime-cpudetect --disable-autodetect --disable-pthreads --disable-network --enable-zlib \
		--disable-everything --disable-avdevice --disable-avfilter --disable-gpl --disable-nonfree \
		--enable-demuxer=$DEMUX --enable-decoder=$VDEC,$ADEC,$ALLPCM --enable-parsers --extra-cflags="-O3 -msimd128 -sUSE_ZLIB=1" --extra-ldflags="-sUSE_ZLIB=1" > configure.log 2>&1 || { tail -5 configure.log ffbuild/config.log; exit 1; }
	grep -E "^License" configure.log; make -j6 install > make.log 2>&1 || { grep -E "error" make.log | head; exit 1; }
fi
emcc -O3 -msimd128 -Iinclude $HERE/mesdec.c -Llib -lavformat -lavcodec -lswresample -lswscale -lavutil -sUSE_ZLIB=1 -o $HERE/mesdec.js \
	-sMODULARIZE=1 -sEXPORT_NAME=MESDec -sENVIRONMENT=worker,node -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=2GB -sINITIAL_MEMORY=33554432 -sSTACK_SIZE=1048576 -sFILESYSTEM=0 -sINCOMING_MODULE_JS_API=mesRead,wasmBinary,locateFile \
	-sEXPORTED_RUNTIME_METHODS=HEAPU8,UTF8ToString,stringToNewUTF8 -sEXPORTED_FUNCTIONS=_free,_malloc
ls -la $HERE
