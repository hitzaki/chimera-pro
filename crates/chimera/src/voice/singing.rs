//! Browser singing controls. Fixed-size state; applying controls never allocates.
use crate::anatomy::human::{HumanBody, N_ARTIC};
use crate::math::clamp;
use crate::sources::glottis::GlottisParams;
use serde::{Deserialize, Serialize};

pub const SOURCE_LIMITS: [(f64, f64); 10] = [
    (0.25, 0.98), (0.3, 0.9), (0.0, 1.0), (0.0, 0.08), (0.0, 0.06),
    (0.02, 0.3), (0.0, 1.0), (0.0, 0.04), (0.0, 0.3), (0.0, 0.7),
];

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct SingingControls {
    pub enabled: bool,
    /// OQ, skew, closing sharpness, abduction, posterior gap, amplitude, effort,
    /// jitter, shimmer, diplophonia. Null means the original source mapping.
    pub source: [Option<f64>; 10],
    pub offsets: [f64; N_ARTIC],
    pub attack: Option<f64>,
    pub release: Option<f64>,
    pub onset_breath: f64,
    pub glide: Option<f64>,
}

fn finite(x: f64, lo: f64, hi: f64, fallback: f64) -> f64 {
    if x.is_finite() { clamp(x, lo, hi) } else { fallback }
}
impl SingingControls {
    pub fn sanitized(mut self) -> Self {
        for (value, (lo, hi)) in self.source.iter_mut().zip(SOURCE_LIMITS) {
            *value = value.filter(|x| x.is_finite()).map(|x| clamp(x, lo, hi));
        }
        for (i, value) in self.offsets.iter_mut().enumerate() {
            let spec = crate::control::articulators::ARTIC_SPECS[i];
            let limit = (spec.max - spec.min) * 0.15;
            *value = finite(*value, -limit, limit, 0.0);
        }
        self.attack = self.attack.filter(|x| x.is_finite()).map(|x| clamp(x, 0.005, 0.5));
        self.release = self.release.filter(|x| x.is_finite()).map(|x| clamp(x, 0.01, 0.8));
        self.glide = self.glide.filter(|x| x.is_finite()).map(|x| clamp(x, 0.03, 0.6));
        self.onset_breath = finite(self.onset_breath, 0.0, 1.0, 0.0);
        self
    }
    pub fn apply(&self, g: &mut GlottisParams) {
        if !self.enabled { return; }
        let params = [&mut g.open_quotient, &mut g.skew, &mut g.closure_sharpness,
            &mut g.abduction, &mut g.chink, &mut g.amplitude, &mut g.effort,
            &mut g.jitter, &mut g.shimmer, &mut g.diplophonia];
        for (target, value) in params.into_iter().zip(self.source) {
            if let Some(value) = value { *target = value; }
        }
    }
}

/// Ratios relative to the current blended body: size, pharynx, tongue radius, lip width.
pub fn structure(mut body: HumanBody, ratios: [f64; 4]) -> HumanBody {
    let ratios = ratios.map(|x| finite(x, 0.85, 1.15, 1.0));
    body.scale *= ratios[0];
    body.pharynx *= ratios[1];
    body.tongue_radius *= ratios[2];
    body.lip_width *= ratios[3];
    body
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sources::glottis::DEFAULT_GLOTTIS;
    #[test]
    fn overrides_are_independent_and_auto_restores_mapping() {
        let mut s = SingingControls { enabled: true, ..Default::default() };
        s.source[0] = Some(0.8);
        let mut g = DEFAULT_GLOTTIS;
        s.apply(&mut g);
        assert_eq!(g.open_quotient, 0.8);
        assert_eq!(g.chink, DEFAULT_GLOTTIS.chink);
        s.source[0] = None;
        g = DEFAULT_GLOTTIS;
        s.apply(&mut g);
        assert_eq!(g.open_quotient, DEFAULT_GLOTTIS.open_quotient);
    }
    #[test]
    fn invalid_controls_cannot_poison_rendering() {
        let mut s = SingingControls::default();
        s.source[0] = Some(f64::NAN);
        s.offsets[0] = f64::INFINITY;
        s.attack = Some(-1.0);
        let s = s.sanitized();
        assert_eq!(s.source[0], None);
        assert_eq!(s.offsets[0], 0.0);
        assert_eq!(s.attack, Some(0.005));
        let b = structure(crate::anatomy::human::BODY_MALE, [f64::NAN, 100.0, -10.0, 1.0]);
        assert_eq!(b.scale, 1.0);
        assert_eq!(b.pharynx, 1.15);
        assert_eq!(b.tongue_radius, 2.25 * 0.85);
    }
}
