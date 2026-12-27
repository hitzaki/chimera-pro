//! Experimental symmetric four-mass body-cover source (CGS, seconds).
//! Inspired by Tokuda et al., NAG/DAGA 2009, pp.1744–1746. This is an independent
//! numerical implementation, not a validated reproduction of a human larynx.
//! Three cover masses couple to one body mass. Aerodynamic pressure acts on a
//! piecewise-linear medial surface upstream of its narrowest section.
use crate::math::{clamp, exp, sqrt};

#[derive(Clone, Debug)]
pub struct BodyCover {
    x: [f64; 4],
    v: [f64; 4],
    dt: f64,
    pub q: f64,
    pub weight: f64,
    pub adduction: f64,
    pub damping: f64,
    pub area: f64,
    pub measured_f0: f64,
    pub contact: f64,
    pub fault: bool,
    elapsed: f64,
    last_cross: f64,
    last_x: f64,
    pub phase: f64,
    posture: [f64; 3],
    posture_ready: bool,
    posture_coef: f64,
}
impl BodyCover {
    pub fn new(fs: f64) -> Self {
        Self {
            x: [1e-5, 0.0, 0.0, 0.0],
            v: [0.0; 4],
            dt: 1.0 / fs,
            q: 1.0,
            weight: 1.0,
            adduction: 0.5,
            damping: 1.0,
            area: 0.036,
            measured_f0: 0.0,
            contact: 0.0,
            fault: false,
            elapsed: 0.0,
            last_cross: 0.0,
            last_x: 0.0,
            phase: 0.0,
            posture: [0.0; 3],
            posture_ready: false,
            posture_coef: 1.0 - exp(-1.0 / (0.004 * fs)),
        }
    }
    pub fn reset(&mut self) {
        self.x = [1e-5, 0.0, 0.0, 0.0];
        self.v = [0.0; 4];
        self.measured_f0 = 0.0;
        self.last_cross = 0.0;
        self.elapsed = 0.0;
        self.last_x = 0.0;
        self.phase = 0.0;
        self.fault = false;
        self.area = 0.036;
        self.contact = 0.0;
        self.posture_ready = false;
    }
    /// Smooth articulatory posture at the simulation sample rate, independently
    /// of tissue vibration. Initial posture is snapped before motion begins so
    /// enabling this does not change the oscillator's initial aerodynamic load.
    pub fn posture(&mut self, abduction: f64, chink: f64, closure: f64) -> [f64; 3] {
        let target = [abduction, chink, closure];
        if !self.posture_ready {
            self.posture = target;
            self.posture_ready = true;
        } else {
            for i in 0..3 {
                self.posture[i] += self.posture_coef * (target[i] - self.posture[i]);
            }
        }
        self.posture
    }
    pub fn openings(&self) -> [f64; 3] {
        let gap = 0.036 / 1.4 + (0.5 - self.adduction) * 0.04;
        core::array::from_fn(|i| 1.4 * (gap + 2.0 * self.x[i]).max(0.0))
    }
    fn acceleration(&self, x: [f64; 4], v: [f64; 4], dp: f64) -> [f64; 4] {
        let q = clamp(self.q, 0.35, 7.0);
        let w = clamp(self.weight, 0.0, 1.0);
        let masses = [
            0.009 * (0.35 + 0.65 * w),
            0.009 * (0.5 + 0.5 * w),
            0.003,
            0.05,
        ];
        let k = [6000.0, 6000.0, 2000.0, 30000.0];
        let zeta = [0.1, 0.4, 0.4, 0.4];
        let gap = 0.036 / 1.4 + (0.5 - self.adduction) * 0.04;
        let h = [
            0.15,
            gap + 2.0 * x[0],
            gap + 2.0 * x[1],
            gap + 2.0 * x[2],
            0.15,
        ];
        let axes = [0.0, 0.05, 0.2, 0.275, 0.3];
        let mut min_index = 1;
        for i in 2..4 {
            if h[i] < h[min_index] {
                min_index = i;
            }
        }
        let min_h = h[min_index].max(0.0);
        let mut f = [0.0; 4];
        // Two-point Gaussian quadrature on each surface segment. Separation after throat.
        for segment in 0..min_index {
            let len = axes[segment + 1] - axes[segment];
            for u in [0.211324865405187, 0.788675134594813] {
                let height = (h[segment] * (1.0 - u) + h[segment + 1] * u).max(1e-5);
                let pressure = dp.max(0.0) * (1.0 - (min_h / height).min(1.0).powi(2));
                let force = 0.5 * len * 1.4 * pressure;
                if segment > 0 {
                    f[segment - 1] += force * (1.0 - u);
                }
                f[segment] += force * u;
            }
        }
        for i in 0..3 {
            let stiffness = k[i] * q;
            let damping = 2.0 * zeta[i] * sqrt(masses[i] * k[i]) * clamp(self.damping, 0.4, 2.0);
            // Large excursions stretch tissue; hardening bounds motion without
            // clipping its displacement or imposing an output waveform.
            let extension = x[i] - x[3];
            let restoring = stiffness * extension * (1.0 + 30.0 * extension * extension)
                + damping * (v[i] - v[3]);
            f[i] -= restoring;
            f[3] += restoring;
            if h[i + 1] < 0.0 {
                f[i] -= 3.0 * stiffness * h[i + 1] * 0.5;
            }
        }
        for (a, b, c) in [(0, 1, 1000.0), (1, 2, 500.0)] {
            let force = c * q * (x[b] - x[a]);
            f[a] += force;
            f[b] -= force;
        }
        f[3] -= k[3] * q * x[3] * (1.0 + 30.0 * x[3] * x[3])
            + 2.0 * zeta[3] * sqrt(masses[3] * k[3]) * self.damping * v[3];
        core::array::from_fn(|i| f[i] / (masses[i] / q))
    }
    /// Pressure-driven integration; no prescribed phase or periodic forcing.
    pub fn next(&mut self, dp: f64) -> f64 {
        if self.fault {
            return 0.0;
        }
        if !dp.is_finite() {
            self.fault = true;
            self.area = 0.0;
            self.measured_f0 = 0.0;
            return 0.0;
        }
        let dt = self.dt * 0.5;
        for _ in 0..2 {
            let x = self.x;
            let v = self.v;
            let a1 = self.acceleration(x, v, dp);
            let x2 = core::array::from_fn(|i| x[i] + 0.5 * dt * v[i]);
            let v2 = core::array::from_fn(|i| v[i] + 0.5 * dt * a1[i]);
            let a2 = self.acceleration(x2, v2, dp);
            let x3 = core::array::from_fn(|i| x[i] + 0.5 * dt * v2[i]);
            let v3 = core::array::from_fn(|i| v[i] + 0.5 * dt * a2[i]);
            let a3 = self.acceleration(x3, v3, dp);
            let x4 = core::array::from_fn(|i| x[i] + dt * v3[i]);
            let v4 = core::array::from_fn(|i| v[i] + dt * a3[i]);
            let a4 = self.acceleration(x4, v4, dp);
            for i in 0..4 {
                self.x[i] += dt * (v[i] + 2.0 * v2[i] + 2.0 * v3[i] + v4[i]) / 6.0;
                self.v[i] += dt * (a1[i] + 2.0 * a2[i] + 2.0 * a3[i] + a4[i]) / 6.0;
            }
        }
        if self.x.iter().any(|x| !x.is_finite() || x.abs() > 1.0)
            || self.v.iter().any(|x| !x.is_finite() || x.abs() > 20000.0)
        {
            self.fault = true;
            self.area = 0.0;
            self.measured_f0 = 0.0;
            return 0.0;
        }
        self.elapsed += self.dt;
        let motion = self.x[2] - self.x[1];
        if self.last_x <= 0.0 && motion > 0.0 {
            let period = self.elapsed - self.last_cross;
            if period > 1.0 / 1600.0 && period < 1.0 / 40.0 && self.last_cross > 0.0 {
                self.measured_f0 = 1.0 / period;
            }
            self.last_cross = self.elapsed;
            self.phase = 0.0;
        } else {
            self.phase = (self.phase + self.dt * self.measured_f0).min(0.999);
        }
        self.last_x = motion;
        if self.elapsed - self.last_cross > 0.05 {
            self.measured_f0 = 0.0;
        }
        let a = self.openings();
        self.area = a[0].min(a[1]).min(a[2]);
        self.contact += (1.0 - exp(-self.dt / 0.02))
            * ((if self.area < 1e-5 { 1.0 } else { 0.0 }) - self.contact);
        self.area
    }
}
