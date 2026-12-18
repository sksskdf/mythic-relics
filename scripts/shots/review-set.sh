#!/bin/bash
# 검토용 스크린숏 한 벌
cd "$(dirname "$0")/../.."
O=${O:-.scratch/shots}; mkdir -p "$O"
U=http://localhost:4300
shot() { xvfb-run -a -s "-screen 0 1600x1800x24" node scripts/shots/shot.mjs "$1" "$2" "$O/$3" "$4" "$5" >/dev/null 2>&1 && echo "ok $3" || echo "FAIL $3"; }
pshot() { DPR=2 xvfb-run -a -s "-screen 0 1600x1800x24" node scripts/shots/shot.mjs "$1" 390x844 "$O/$2" "$3" "$4" >/dev/null 2>&1 && echo "ok $2" || echo "FAIL $2"; }
P='const r=__game.run,m=__game.meta; setInterval(()=>{if(r.hero.hp<r.hero.max*0.6)r.hero.hp=r.hero.max},40);'
G='m.bag=[{uid:901,slot:"weapon",kind:"hammer",rarity:2,tier:2,plus:3,aff:[{stat:"dmg",v:14},{stat:"crit",v:5}]},{uid:902,slot:"armor",kind:"plate",rarity:1,tier:2,plus:1,aff:[{stat:"hp",v:18}]},{uid:903,slot:"charm",kind:"amulet",rarity:3,tier:3,plus:0,aff:[{stat:"cd",v:-8},{stat:"relic",v:1,relic:"mjolnir"},{stat:"faith",v:20}]},{uid:904,slot:"weapon",kind:"spear",rarity:1,tier:1,plus:0,aff:[{stat:"reach",v:10}]},{uid:905,slot:"armor",kind:"leather",rarity:0,tier:1,plus:0,aff:[{stat:"speed",v:6}]},{uid:906,slot:"charm",kind:"ring",rarity:2,tier:2,plus:2,aff:[{stat:"aspd",v:12}]}]; m.eq={weapon:901,armor:902,charm:903}; m.ore=37; r.refreshBase&&r.refreshBase();'
FUSE='r.relics.mjolnir=5; r.relics.megingjord=5; r.refreshPower(); r.pickFrom="fuse"; r.picking=r.options("fuse");'
THOR='r.relics.mjolnir=5; r.relics.megingjord=5; r.relics.gungnir=3; r.relics.apollo=2; r.relics.hermes=2; r.refreshPower(); r.pickFrom="fuse"; r.choose({id:"fuse",cls:"thor",level:0,synergy:null}); r.picking=null;'
shot "$U/?fresh" 1280x720 01-title.png "" 1500
shot "$U/?fresh&world" 1280x720 02-town.png "$P const s=r.map.shrines[0]; r.hero.x=s.x-20; r.hero.y=s.y+30" 1800
shot "$U/?fresh&world" 1280x720 03-forge.png "$P $G const f=r.map.facilities.find(x=>x.id===\"forge\"); r.hero.x=f.x+9; r.hero.y=f.y+8" 1800
shot "$U/?fresh&world" 1280x720 04-hall.png "$P m.found=[\"thor\"]; const f=r.map.facilities.find(x=>x.id===\"hall\"); r.hero.x=f.x; r.hero.y=f.y+8" 1800
shot "$U/?fresh&world" 1280x720 05-storage.png "$P $G const f=r.map.facilities.find(x=>x.id===\"chest\"); r.hero.x=f.x; r.hero.y=f.y+8" 1800
shot "$U/?fresh&world&at=1&autoplay" 1280x720 06-fight-r1.png "$P r.relics.gungnir=2; r.relics.mjolnir=3; r.relics.megingjord=2; r.refreshPower();" 7000
shot "$U/?fresh&world&at=2&autoplay" 1280x720 07-thor-fight.png "$P $G $THOR setTimeout(()=>{r.cds.c_thor=0},7700);" 8000
shot "$U/?fresh&world&at=1" 1280x720 08-fuse-card.png "$P r.relics.gungnir=2; $FUSE" 1500
shot "$U/?fresh&world&at=2" 1280x720 09-shrine-reward.png "$P r.relics.mjolnir=3; r.relics.megingjord=4; r.refreshPower(); r.pickFrom=\"shrine\"; r.picking=r.options(\"shrine\");" 1500
shot "$U/?fresh&world&at=3" 1280x720 10-build.png "$P $G $THOR r.relics.huginn=3; r.relics.gungnir=4; r.refreshPower(); r.lifeKills=80; setTimeout(()=>dispatchEvent(new KeyboardEvent(\"keydown\",{key:\"b\"})),300)" 1500
shot "$U/?fresh&world&at=3" 1280x720 11-codex.png "$P m.found=[\"thor\",\"odin\"]; setTimeout(()=>{dispatchEvent(new KeyboardEvent(\"keydown\",{key:\"b\"})); setTimeout(()=>document.querySelector(\"[data-btab=codex]\").click(),200)},300)" 1600
shot "$U/?fresh&world&at=3" 1280x720 12-boss.png "$P $THOR const l=r.map.lairs[2]; r.hero.x=l.x-l.r*0.6; r.hero.y=l.y" 8000
shot "$U/?fresh&world&at=4&autoplay" 1280x720 13-asgard.png "$P $G r.classes=[{id:\"thor\",k0:0,awake:2},{id:\"odin\",k0:0,awake:2}]; r.fused.mjolnir=\"thor\";r.fused.megingjord=\"thor\";r.fused.gungnir=\"odin\";r.fused.huginn=\"odin\"; r.ascended=\"asgard\"; r.refreshPower();" 9000
shot "$U/?fresh&world&at=1" 1280x720 14-secret-shrine.png "$P const s=r.map.secrets.find(x=>x.region===1); r.hero.x=s.x-20; r.hero.y=s.y+40" 1500
shot "$U/?fresh&world&at=6&autoplay" 1280x720 15-region6.png "$P r.relics.trident=3; r.relics.aegis=2; r.relics.apollo=3; r.refreshPower();" 6000
shot "$U/?fresh&world&at=1&autoplay" 1280x720 16-fall.png "const r=__game.run; setTimeout(()=>{r.giveItem(2,r.hero.x,r.hero.y); r.giveOre(6,r.hero.x,r.hero.y)},2500); setTimeout(()=>{r.hero.hp=0},9000)" 10000
pshot "$U/?fresh&world&at=2&autoplay" 17-phone-fight.png "$P $G $THOR" 8000
pshot "$U/?fresh&world&at=3" 18-phone-build.png "$P $G $THOR r.relics.huginn=3; r.refreshPower(); setTimeout(()=>dispatchEvent(new KeyboardEvent(\"keydown\",{key:\"b\"})),300)" 1500
pshot "$U/?fresh&world&at=1" 19-phone-fuse.png "$P $FUSE" 1500
pshot "$U/?fresh&world" 20-phone-forge.png "$P $G const f=r.map.facilities.find(x=>x.id===\"forge\"); r.hero.x=f.x+9; r.hero.y=f.y+8" 1800
pshot "$U/?fresh&world" 21-phone-town.png "$P const s=r.map.shrines[0]; r.hero.x=s.x-40; r.hero.y=s.y-30" 1800
shot "$U/?fresh&world" 1280x720 22-storage-hero.png "$P $G $THOR const f=r.map.facilities.find(x=>x.id===\"chest\"); r.hero.x=f.x; r.hero.y=f.y+8; setTimeout(()=>document.querySelector(\".herolink\").click(),1200); setTimeout(()=>{const e=document.querySelectorAll(\".rslot\")[0]; e.dispatchEvent(new PointerEvent(\"pointerover\",{bubbles:true,pointerType:\"mouse\"}))},1500)" 2000
