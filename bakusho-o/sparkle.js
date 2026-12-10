
  // Pre-render a fire particle
  const fireParticle = document.createElement('canvas');
  fireParticle.width = 60;
  fireParticle.height = 60;
  const pCtx = fireParticle.getContext('2d');
  const gradient = pCtx.createRadialGradient(30, 30, 0, 30, 30, 30);
  gradient.addColorStop(0, 'rgba(255, 255, 200, 1)'); // white-yellow core
  gradient.addColorStop(0.15, 'rgba(255, 150, 0, 0.8)'); // bright orange
  gradient.addColorStop(0.5, 'rgba(255, 30, 0, 0.4)'); // deep red
  gradient.addColorStop(1, 'rgba(255, 0, 0, 0)');
  pCtx.fillStyle = gradient;
  pCtx.fillRect(0, 0, 60, 60);

  class FireSystem {
    constructor(canvas, duration) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: true });
      this.particles = [];
      this.duration = duration;
      this.startTime = Date.now();
      
      this.canvas.width = this.canvas.offsetWidth || 500;
      this.canvas.height = this.canvas.offsetHeight || 150;
      
      this.animate();
    }
    
    emitBurst() {
      // Emit a huge amount of fire across the entire width instantly
      for(let i=0; i<15; i++) {
        let x = Math.random() * this.canvas.width;
        let y = this.canvas.height / 2 + (Math.random() - 0.5) * 80 + 20;
        this.particles.push({
          x: x,
          y: y,
          vx: (Math.random() - 0.5) * 6, // explode outwards
          vy: -Math.random() * 12 - 2, // aggressive upward burst
          life: 1,
          decay: Math.random() * 0.04 + 0.02, // quick fade
          size: Math.random() * 50 + 20 // massive flames
        });
      }
    }
    
    animate() {
      let now = Date.now();
      let elapsed = now - this.startTime;
      let progress = Math.min(elapsed / this.duration, 1);
      
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.ctx.globalCompositeOperation = 'lighter';
      
      if (progress >= 1) {
        this.particles = [];
      } else {
        // Keep bursting for the first 300ms (BOM! effect)
        if (elapsed < 300) {
          this.emitBurst();
        }
      }
      
      for(let i = this.particles.length - 1; i >= 0; i--) {
        let p = this.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.decay;
        
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        
        this.ctx.globalAlpha = p.life;
        let drawSize = p.size * (p.life + 0.2); // Flames stay somewhat large as they fade
        this.ctx.drawImage(fireParticle, p.x - drawSize/2, p.y - drawSize/2, drawSize, drawSize);
      }
      this.ctx.globalAlpha = 1.0;
      
      if (progress < 1 || this.particles.length > 0) {
        requestAnimationFrame(() => this.animate());
      }
    }
  }

  // ランキングの炎と文字の出る時刻（秒。ランキングに切り替わった時点から）。行の並びは [1位, 2位, 3位]。
  // 背景が1秒かけて出たあと、3位→2位→1位の順に燃え上がる
  const RANK_FIRE_AT = [3.8, 2.4, 1.0];
  const RANK_TEXT_AFTER = 0.3; // 炎が燃え上がってから文字が出るまで

  function startSparkles() {
    setTimeout(() => {
      document.querySelectorAll('.particle-canvas').forEach(canvas => {
        let delay = parseFloat(canvas.dataset.delay || 0) * 1000;
        setTimeout(() => {
           new FireSystem(canvas, 1500);
        }, delay);
      });
    }, 50);
  }
