//! Experimental register intent and pitch servo. Intent is not a diagnosis of M1/M2.
use crate::math::{clamp, exp, ln};
use serde::{Deserialize, Serialize};
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct RegisterControls {
    pub physical: bool,
    /// 0 custom, 1 chest-like, 2 falsetto-like, 3 head-like, 4 coordinated blend.
    pub style: u32,
    pub weight: f64,
    pub adduction: f64,
    pub damping: f64,
    /// Style transition time constant in seconds.
    pub transition: f64,
    /// Manual tension: None uses a feedback controller driven by measured vibration.
    pub tension: Option<f64>,
}
impl Default for RegisterControls {
    fn default() -> Self {
        Self::neutral()
    }
}
impl RegisterControls {
    pub fn neutral() -> Self {
        Self {
            physical: false,
            style: 0,
            weight: 1.0,
            adduction: 0.5,
            damping: 1.0,
            transition: 0.08,
            tension: None,
        }
    }
    pub fn sanitized(mut self) -> Self {
        let finite = |x: f64, lo, hi, default| {
            if x.is_finite() {
                clamp(x, lo, hi)
            } else {
                default
            }
        };
        self.style = self.style.min(4);
        self.weight = finite(self.weight, 0.0, 1.0, 1.0);
        self.adduction = finite(self.adduction, 0.0, 1.0, 0.5);
        self.damping = finite(self.damping, 0.7, 1.3, 1.0);
        self.transition = finite(self.transition, 0.01, 1.0, 0.08);
        self.tension = self
            .tension
            .filter(|x| x.is_finite())
            .map(|x| clamp(x, 0.5, 6.0));
        self
    }
    pub fn targets(self, hz: f64) -> (f64, f64) {
        match self.style {
            1 => (1.0, 0.75),
            2 => (0.0, 0.25),
            3 => (0.2, 0.8),
            // A smooth control path through tissue/closure settings, not two audio signals.
            4 => {
                let u = clamp(ln(hz.max(100.0) / 180.0) / ln(500.0 / 180.0), 0.0, 1.0);
                (1.0 - 0.85 * u, 0.75 - 0.1 * u)
            }
            _ => (self.weight, self.adduction),
        }
    }
}
#[derive(Clone, Debug)]
pub struct RegisterState {
    pub controls: RegisterControls,
    pub q: f64,
    pub weight: f64,
    pub adduction: f64,
    pub target: f64,
    pub out_of_range: bool,
    correction: f64,
}
impl Default for RegisterState {
    fn default() -> Self {
        Self {
            controls: RegisterControls::neutral(),
            q: 1.0,
            weight: 1.0,
            adduction: 0.5,
            target: 110.0,
            out_of_range: false,
            correction: 1.0,
        }
    }
}
impl RegisterState {
    pub fn update(&mut self, hz: f64, measured: f64, voiced: bool, dt: f64) {
        let previous_target = self.target;
        self.out_of_range = !(130.0..=650.0).contains(&hz);
        self.target = clamp(hz, 130.0, 650.0);
        let (w, a) = self.controls.targets(self.target);
        let sm = 1.0 - exp(-dt / self.controls.transition);
        self.weight += sm * (w - self.weight);
        self.adduction += sm * (a - self.adduction);
        if voiced && measured > 60.0 && measured < 1200.0 && self.controls.tension.is_none() {
            // Stiffness scales with Q and moving mass with 1/Q in BodyCover, so
            // natural frequency is locally proportional to Q. Estimate the plant's
            // frequency-per-Q from measured motion, rather than integrating target
            // error while the requested pitch is already moving through a glide.
            let observed = self.q * (118.0 + 50.0 * (1.0 - self.weight)) / measured;
            self.correction *=
                exp(clamp(ln(observed / self.correction), -0.7, 0.7) * (1.0 - exp(-dt / 0.05)));
            self.correction = clamp(self.correction, 0.5, 2.0);
        }
        let base = 118.0 + 50.0 * (1.0 - self.weight);
        // Partially compensate the known 15 ms tension actuator lag on a moving target.
        // This changes tissue tension, never phase or the rendered sample clock.
        let lead = if dt > 0.0 && previous_target >= 130.0 && self.controls.tension.is_none() {
            exp(clamp(
                ln(self.target / previous_target) * 0.0075 / dt,
                -0.12,
                0.12,
            ))
        } else {
            1.0
        };
        let desired = self
            .controls
            .tension
            .unwrap_or(self.target / base * self.correction * lead);
        self.q += (1.0 - exp(-dt / 0.015)) * (clamp(desired, 0.5, 6.0) - self.q);
    }
}
