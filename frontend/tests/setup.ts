import '@testing-library/jest-dom/vitest';
import {afterEach, vi} from 'vitest';
import {cleanup} from '@testing-library/react';
afterEach(()=>{cleanup();localStorage.clear();vi.clearAllMocks();});
window.matchMedia = vi.fn().mockImplementation(()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
global.IntersectionObserver = class {observe(){} unobserve(){} disconnect(){}} as any;
