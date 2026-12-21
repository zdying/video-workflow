# fonts/
cn.py fonts 从技能共享全量源字体（assets/fonts/，scripts/resources.sh 一次下载）
本地生成的 OFL 字体子集（sc900/sc500/it800/it500/it600i.woff2）
+ charset.txt 清单 + fonts-manifest.json + OFL-*.txt。不联网下载。
文本改动后重跑 cn.py fonts，缺字检查必须为 0 才能交付。
