// Um pequeno onsen em pixels, desenhado sem imagens ou dependências externas.
(() => {
  if (document.querySelector('.qyrex-pixel-background')) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'qyrex-pixel-background';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('role', 'presentation');
  const ctx = canvas.getContext('2d', { alpha:true });
  if (!ctx) return;
  document.body.prepend(canvas);
  document.body.classList.add('qyrex-pixel-scene');

  const backdrop = document.createElement('canvas');
  const back = backdrop.getContext('2d');
  if (!back) { canvas.remove(); return; }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const root = document.documentElement;
  let width = 1, height = 1, cell = 4;
  let palette;
  let timer = 0, resizeFrame = 0;
  let phase = 0, lastTime = 0, lastRipple = 0;
  let pageActive = true;
  const pointer = { x:0, y:0, targetX:0, targetY:0, active:false, px:-100, py:-100 };
  const ripples = [];
  const random = (seed) => { const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return value - Math.floor(value); };
  const rgb = (value) => {
    const hex = value.trim().match(/^#([a-f\d]{6})$/i);
    if (hex) return [0,2,4].map((offset) => parseInt(hex[1].slice(offset, offset + 2), 16));
    return (value.match(/[\d.]+/g) || ['13','16','32']).slice(0,3).map(Number);
  };
  const mix = (a, b, amount) => a.map((channel, i) => Math.round(channel * (1 - amount) + b[i] * amount));
  const color = (value) => `rgb(${value.join(' ')})`;
  const rect = (context, x, y, w, h, fill) => {
    context.fillStyle = fill;
    context.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  };

  function readPalette() {
    const styles = getComputedStyle(root);
    const bg = rgb(styles.getPropertyValue('--bg'));
    const water = rgb(styles.getPropertyValue('--water'));
    const accent = rgb(styles.getPropertyValue('--accent'));
    const ink = rgb(styles.getPropertyValue('--ink'));
    const day = ['light','sand'].includes(root.dataset.siteTheme);
    palette = {
      day, bg,
      far:color(mix(bg, water, day ? .17 : .14)),
      ridge:color(mix(bg, water, day ? .25 : .21)),
      forest:color(mix(bg, water, day ? .34 : .29)),
      leaf:color(mix(bg, water, day ? .46 : .37)),
      lake:color(mix(bg, water, day ? .12 : .11)),
      ripple:color(mix(bg, water, day ? .42 : .33)),
      stone:color(mix(bg, ink, day ? .18 : .14)),
      stoneTop:color(mix(bg, ink, day ? .28 : .23)),
      skyLight:color(mix(bg, day ? accent : water, day ? .52 : .48)),
      cloud:color(mix(bg, day ? water : ink, day ? .2 : .14)),
      firefly:color(mix(bg, accent, day ? .5 : .7)),
      capy:color(mix(bg, [166,112,63], day ? .58 : .57)),
      capyLight:color(mix(bg, [206,153,92], day ? .62 : .63)),
      orange:color(mix(bg, accent, .84)),
    };
    canvas.dataset.theme = root.dataset.siteTheme || 'onsen';
  }

  function mountain(context, base, amplitude, seed, fill) {
    const w = backdrop.width;
    // As colunas formam os degraus da silhueta, sem curvas suavizadas.
    for (let x = 0; x < w; x += 3) {
      const ratio = x / w;
      const peaks = Math.sin(ratio * 10 + seed) * .43 + Math.sin(ratio * 23 + seed * 2) * .18;
      const y = Math.round((base - amplitude * (.55 + peaks)) / 2) * 2;
      rect(context, x, y, 3, backdrop.height - y, fill);
    }
  }

  function pine(context, x, y, size, fill) {
    rect(context, x, y - size, 1, size + 2, fill);
    for (let branch = 0; branch < 4; branch++) {
      const span = 2 + branch * 2;
      rect(context, x - span, y - size + branch * size / 4 + 1, span * 2 + 1, 2, fill);
      rect(context, x - span + 1, y - size + branch * size / 4 - 1, span * 2 - 1, 2, fill);
    }
  }

  function buildBackdrop() {
    back.clearRect(0,0,backdrop.width,backdrop.height);
    const w = backdrop.width, h = backdrop.height;
    const moonX = Math.round(w * .86), moonY = Math.round(h * .15);
    // Sol e lua com contorno em degraus; a abertura da lua usa a cor do céu.
    rect(back,moonX + 2,moonY,7,11,palette.skyLight);
    rect(back,moonX,moonY + 2,11,7,palette.skyLight);
    if (!palette.day) {
      rect(back,moonX + 5,moonY - 1,7,8,color(palette.bg));
      rect(back,moonX + 8,moonY + 6,4,2,color(palette.bg));
    }
    mountain(back,h * .74,h * .23,1.7,palette.far);
    mountain(back,h * .82,h * .16,4.2,palette.ridge);
    // Um bosque distante em cada margem deixa o centro livre para leitura.
    for (let i = 0; i < 9; i++) {
      const left = i < 5;
      const x = left ? 3 + i * 8 : w - 7 - (i - 5) * 10;
      const y = h * (.79 + random(i + 4) * .04);
      pine(back,x,y,9 + random(i + 9) * 12,palette.forest);
    }
  }

  function resize() {
    cell = innerWidth < 760 ? 3 : 4;
    width = Math.max(1,Math.ceil(innerWidth / cell));
    height = Math.max(1,Math.ceil(innerHeight / cell));
    canvas.width = width; canvas.height = height;
    backdrop.width = width + 16; backdrop.height = height + 8;
    ctx.imageSmoothingEnabled = false;
    back.imageSmoothingEnabled = false;
    readPalette();
    buildBackdrop();
    paint();
  }

  function sky(time) {
    if (palette.day) {
      for (let i = 0; i < 3; i++) {
        const x = width * (.12 + i * .31) + Math.sin(time * .035 + i) * 2 + pointer.x;
        const y = height * (.14 + i % 2 * .13);
        rect(ctx,x,y,17,2,palette.cloud);
        rect(ctx,x + 3,y - 2,10,2,palette.cloud);
        rect(ctx,x + 6,y - 3,5,1,palette.cloud);
      }
    } else {
      for (let i = 0; i < 18; i++) {
        const x = random(i + 2) * width;
        const y = (random(i + 32) * .48 + .04) * height;
        ctx.globalAlpha = .32 + (Math.sin(time * .48 + i * 2.1) + 1) * .21;
        rect(ctx,x + pointer.x * .5,y,1,1,palette.skyLight);
        if (i % 7 === 0) {
          rect(ctx,x - 1 + pointer.x * .5,y,3,1,palette.skyLight);
          rect(ctx,x + pointer.x * .5,y - 1,1,3,palette.skyLight);
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  function lake(time) {
    const surface = Math.round(height * .82);
    rect(ctx,0,surface,width,height - surface,palette.lake);
    for (let i = 0; i < 26; i++) {
      const x = random(i + 90) * width + Math.sin(time * .22 + i * 1.3) * 3 + pointer.x * 1.3;
      const y = surface + 2 + random(i + 140) * (height - surface - 4);
      const length = 2 + random(i + 67) * 9;
      ctx.globalAlpha = .3 + random(i + 11) * .45;
      rect(ctx,x,y,length,1,palette.ripple);
    }
    ctx.globalAlpha = 1;
    for (let i = ripples.length - 1; i >= 0; i--) {
      const ripple = ripples[i];
      const age = time - ripple.at;
      if (age > 1.6) { ripples.splice(i,1); continue; }
      const radius = 2 + age * 7;
      ctx.globalAlpha = (1 - age / 1.6) * .8;
      rect(ctx,ripple.x - radius * .7,ripple.y - radius * .3,radius * 1.4,1,palette.ripple);
      rect(ctx,ripple.x - radius,ripple.y - 1,2,2,palette.ripple);
      rect(ctx,ripple.x + radius - 1,ripple.y - 1,2,2,palette.ripple);
      rect(ctx,ripple.x - radius * .7,ripple.y + radius * .3,radius * 1.4,1,palette.ripple);
    }
    ctx.globalAlpha = 1;
  }

  function bamboo(x, bottom, stalkHeight, time, direction) {
    const sway = Math.round(Math.sin(time * .55 + direction) + pointer.x * 1.4);
    const stalk = x + sway;
    rect(ctx,x,bottom - stalkHeight * .5,2,stalkHeight * .5,palette.forest);
    rect(ctx,stalk,bottom - stalkHeight,2,stalkHeight * .56,palette.forest);
    for (let branch = 0; branch < 4; branch++) {
      const y = bottom - stalkHeight + 3 + branch * stalkHeight / 5;
      const side = branch % 2 ? -direction : direction;
      rect(ctx,stalk - 1,y,4,1,palette.leaf);
      for (let leaf = 0; leaf < 3; leaf++) {
        const tip = stalk + side * (3 + leaf * 3);
        rect(ctx,Math.min(stalk,tip),y + leaf * 2,Math.abs(stalk - tip) + 1,1,palette.forest);
        rect(ctx,tip - 2,y + leaf * 2 - 1,5,2,palette.leaf);
        rect(ctx,tip - 1,y + leaf * 2 - 2,3,1,palette.leaf);
      }
    }
  }

  function spring(time) {
    const x = Math.round(Math.min(width * .09,30) + pointer.x * 1.8);
    const y = Math.round(height * .91);
    // Pedras e uma pequena capivara aquecida na água, com uma laranja na cabeça.
    rect(ctx,x - 12,y - 2,27,5,palette.stone);
    rect(ctx,x - 9,y - 5,21,2,palette.stoneTop);
    rect(ctx,x - 13,y - 1,4,5,palette.stoneTop);
    rect(ctx,x + 11,y - 1,4,5,palette.stoneTop);
    rect(ctx,x - 9,y - 3,20,6,palette.lake);
    rect(ctx,x - 7,y - 8,12,6,palette.capy);
    rect(ctx,x - 5,y - 10,8,3,palette.capyLight);
    rect(ctx,x + 1,y - 11,7,7,palette.capy);
    rect(ctx,x + 5,y - 8,5,3,palette.capy);
    rect(ctx,x + 1,y - 12,2,2,palette.capyLight);
    rect(ctx,x + 6,y - 9,1,1,color(palette.bg));
    rect(ctx,x + 3,y - 15,3,3,palette.orange);
    rect(ctx,x + 5,y - 16,2,1,palette.leaf);
    rect(ctx,x - 7,y - 2,17,1,palette.ripple);
    for (let i = 0; i < 2; i++) {
      const drift = Math.round(Math.sin(time * .48 + i * 2) * 1.5);
      const lift = (time * 1.2 + i * 3) % 6;
      ctx.globalAlpha = .32 * (1 - lift / 8);
      rect(ctx,x - 7 + i * 15 + drift,y - 10 - lift,1,3,palette.ripple);
      rect(ctx,x - 6 + i * 15 + drift,y - 13 - lift,1,2,palette.ripple);
    }
    ctx.globalAlpha = 1;
  }

  function fireflies(time) {
    for (let i = 0; i < (palette.day ? 3 : 7); i++) {
      const side = i % 2 ? .91 : .07;
      let x = width * side + Math.sin(time * .38 + i * 2) * 5;
      let y = height * (.53 + random(i + 70) * .27) + Math.sin(time * .3 + i) * 3;
      if (pointer.active) {
        const dx = x - pointer.px, dy = y - pointer.py;
        const distance = Math.hypot(dx,dy);
        if (distance < 24) {
          const force = (1 - distance / 24) * 5;
          x += dx / Math.max(1,distance) * force;
          y += dy / Math.max(1,distance) * force;
        }
      }
      ctx.globalAlpha = palette.day ? .4 : .35 + (Math.sin(time * .8 + i) + 1) * .25;
      rect(ctx,x,y,1,i % 3 === 0 ? 2 : 1,palette.firefly);
    }
    ctx.globalAlpha = 1;
  }

  function paint() {
    if (!palette) return;
    const time = reduced.matches ? 0 : phase;
    ctx.clearRect(0,0,width,height);
    ctx.drawImage(backdrop,Math.round(-8 + pointer.x * 2),Math.round(-4 + pointer.y));
    sky(time);
    lake(time);
    bamboo(3 + pointer.x,height * .94,Math.min(height * .33,75),time,1);
    bamboo(width - 5 + pointer.x,height,Math.min(height * .4,85),time + 2,-1);
    spring(time);
    fireflies(time);
    // Uma reserva de contraste no centro mantém títulos e parágrafos legíveis.
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.scale(width,height);
    const veil = ctx.createRadialGradient(.49,.35,.08,.49,.35,.66);
    veil.addColorStop(0,'rgba(0,0,0,.97)');
    veil.addColorStop(.5,'rgba(0,0,0,.88)');
    veil.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle = veil;
    ctx.fillRect(0,0,1,1);
    ctx.restore();
  }

  const canAnimate = () => !reduced.matches && !document.hidden && pageActive && !document.body.classList.contains('image-viewer-open');
  function tick() {
    timer = 0;
    if (!canAnimate()) { sync(); return; }
    const now = performance.now();
    phase += Math.min(.1,(now - lastTime) / 1000);
    lastTime = now;
    pointer.x += (pointer.targetX - pointer.x) * .12;
    pointer.y += (pointer.targetY - pointer.y) * .12;
    paint();
    timer = setTimeout(tick,50);
  }
  function sync() {
    const moving = canAnimate();
    canvas.dataset.motion = reduced.matches ? 'reduced' : moving ? 'animated' : 'paused';
    if (!moving) {
      clearTimeout(timer); timer = 0;
      pointer.x = pointer.y = pointer.targetX = pointer.targetY = 0;
      pointer.active = false;
      ripples.length = 0;
      if (reduced.matches) paint();
    } else if (!timer) {
      lastTime = performance.now();
      timer = setTimeout(tick,50);
    }
  }
  document.addEventListener('pointermove',(event) => {
    if (reduced.matches || !finePointer.matches || event.pointerType === 'touch') return;
    pointer.targetX = event.clientX / innerWidth * 2 - 1;
    pointer.targetY = event.clientY / innerHeight * 2 - 1;
    pointer.px = event.clientX / cell;
    pointer.py = event.clientY / cell;
    pointer.active = true;
    if (pointer.py > height * .8 && phase - lastRipple > .3) {
      if (ripples.length >= 4) ripples.shift();
      ripples.push({ x:pointer.px,y:pointer.py,at:phase });
      lastRipple = phase;
    }
  },{ passive:true });
  document.documentElement.addEventListener('pointerleave',() => {
    pointer.targetX = pointer.targetY = 0;
    pointer.active = false;
  });
  addEventListener('resize',() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(resize);
  },{ passive:true });
  new MutationObserver(() => { readPalette(); buildBackdrop(); paint(); }).observe(root,{ attributes:true,attributeFilter:['data-site-theme'] });
  new MutationObserver(sync).observe(document.body,{ attributes:true,attributeFilter:['class'] });
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change',sync);
  finePointer.addEventListener('change',() => { pointer.active = false; pointer.targetX = pointer.targetY = 0; });
  addEventListener('pagehide',() => { pageActive = false; sync(); });
  addEventListener('pageshow',() => { pageActive = true; sync(); });
  resize();
  sync();
})();
