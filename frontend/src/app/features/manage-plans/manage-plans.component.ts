import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-manage-plans',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './manage-plans.component.html',
})
export class ManagePlansComponent {}
