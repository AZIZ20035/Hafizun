import {
  Component,
  ElementRef,
  Input,
  OnDestroy,
  OnInit,
  ViewChild,
  AfterViewInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vRot: number;
  alpha: number;
  shape: 'rect' | 'circle' | 'star';
}

@Component({
  selector: 'app-confetti-canvas',
  standalone: true,
  imports: [CommonModule],
  template: `
    <canvas
      #confettiCanvas
      class="pointer-events-none absolute inset-0 z-0 h-full w-full"
      style="touch-action: none;"
    ></canvas>
  `,
  styles: [
    `
      :host {
        display: block;
        pointer-events: none;
        position: absolute;
        inset: 0;
        z-index: 0;
        overflow: hidden;
      }
    `,
  ],
})
export class ConfettiCanvasComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() score = 90;
  @ViewChild('confettiCanvas') canvasRef!: ElementRef<HTMLCanvasElement>;

  private animId: number | null = null;
  private particles: Particle[] = [];
  private ctx: CanvasRenderingContext2D | null = null;

  ngOnInit(): void {}

  ngAfterViewInit(): void {
    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d');
    this.resizeCanvas();

    window.addEventListener('resize', this.onResize);
    this.initConfetti();
    this.loop();
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.onResize);
    if (this.animId !== null) {
      cancelAnimationFrame(this.animId);
    }
  }

  private onResize = (): void => {
    this.resizeCanvas();
  };

  private resizeCanvas(): void {
    if (!this.canvasRef) return;
    const canvas = this.canvasRef.nativeElement;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  private initConfetti(): void {
    const count = this.score >= 90 ? 120 : this.score >= 70 ? 80 : 40;
    const width = window.innerWidth;
    const height = window.innerHeight;

    let palette: string[];
    if (this.score >= 90) {
      // Golden & Emerald royal celebration
      palette = ['#cfa83c', '#ffd700', '#f3e5ab', '#10b981', '#ffffff', '#aa7c11'];
    } else if (this.score >= 70) {
      // Emerald & Gold
      palette = ['#cfa83c', '#10b981', '#34d399', '#f3e5ab', '#f59e0b'];
    } else {
      // Gentle encouraging warm ambient particles
      palette = ['#cfa83c', '#f97316', '#fbbf24', '#f3e5ab'];
    }

    this.particles = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.random() * Math.PI) / 2 + Math.PI / 4; // Upwards spread
      const speed = Math.random() * 12 + 8;
      this.particles.push({
        x: width * 0.5 + (Math.random() * 200 - 100),
        y: height * 0.4,
        vx: Math.cos(angle) * (Math.random() > 0.5 ? speed : -speed) * 0.8,
        vy: -Math.sin(angle) * speed,
        size: Math.random() * 8 + 6,
        color: palette[Math.floor(Math.random() * palette.length)],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.2,
        alpha: 1,
        shape: Math.random() > 0.3 ? 'rect' : Math.random() > 0.5 ? 'star' : 'circle',
      });
    }
  }

  private loop = (): void => {
    if (!this.ctx || !this.canvasRef) return;
    const canvas = this.canvasRef.nativeElement;
    this.ctx.clearRect(0, 0, canvas.width, canvas.height);

    let activeCount = 0;
    for (const p of this.particles) {
      if (p.alpha <= 0.01) continue;
      activeCount++;

      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.25; // gravity
      p.vx *= 0.99; // drag
      p.rotation += p.vRot;

      if (p.y > canvas.height * 0.5) {
        p.alpha -= 0.012; // gradual fade out when falling down
      }

      this.ctx.save();
      this.ctx.globalAlpha = Math.max(0, p.alpha);
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate(p.rotation);
      this.ctx.fillStyle = p.color;

      if (p.shape === 'rect') {
        this.ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      } else if (p.shape === 'circle') {
        this.ctx.beginPath();
        this.ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        this.ctx.fill();
      } else {
        // Star particle
        this.drawStar(this.ctx, 0, 0, 4, p.size / 2, p.size / 4);
      }

      this.ctx.restore();
    }

    if (activeCount > 0) {
      this.animId = requestAnimationFrame(this.loop);
    }
  };

  private drawStar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    spikes: number,
    outerRadius: number,
    innerRadius: number,
  ): void {
    let rot = (Math.PI / 2) * 3;
    let x = cx;
    let y = cy;
    const step = Math.PI / spikes;

    ctx.beginPath();
    ctx.moveTo(cx, cy - outerRadius);
    for (let i = 0; i < spikes; i++) {
      x = cx + Math.cos(rot) * outerRadius;
      y = cy + Math.sin(rot) * outerRadius;
      ctx.lineTo(x, y);
      rot += step;

      x = cx + Math.cos(rot) * innerRadius;
      y = cy + Math.sin(rot) * innerRadius;
      ctx.lineTo(x, y);
      rot += step;
    }
    ctx.lineTo(cx, cy - outerRadius);
    ctx.closePath();
    ctx.fill();
  }
}
