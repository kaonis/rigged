use flate2::read::GzDecoder;
use rigged_core::{hops::Library, planner::Planner};
use std::{io::Read, sync::Mutex};
use trial::{Tally, chain, layouts};

/// cargo run -p trial -- [throws] [milliseconds per throw] [crashing blocks to aim for]
fn main() {
    let a: Vec<f64> = std::env::args().skip(1).map(|a| a.parse().expect("a number")).collect();
    let get = |i: usize, or: f64| a.get(i).copied().unwrap_or(or);
    let (chains, budget, crashes) = ((get(0, 200.0) / 5.0).ceil() as u64, get(1, 400.0), get(2, 24.0) as usize);
    let mut bytes = vec![];
    GzDecoder::new(std::fs::File::open("web/public/hops.pack").expect("run the recorder first")).read_to_end(&mut bytes).unwrap();
    let (planner, all) = (Planner::new(Library::unpack(&bytes).unwrap()), layouts());
    let (next, results) = (Mutex::new(0..chains), Mutex::new(vec![]));
    std::thread::scope(|s| {
        for _ in 0..8 {
            s.spawn(|| {
                let mut t = Tally::default();
                while let Some(seed) = { let n = next.lock().unwrap().next(); n } {
                    chain(&planner, &all, seed + 1, budget, crashes, &mut t);
                }
                results.lock().unwrap().push(t);
            });
        }
    });
    let r = results.into_inner().unwrap();
    let sum = |f: fn(&Tally) -> usize| r.iter().map(f).sum::<usize>();
    let n = sum(|t| t.throws);
    let each = |f: fn(&Tally) -> usize| sum(f) as f64 / n as f64;
    let mut ms: Vec<_> = r.iter().flat_map(|t| t.ms.clone()).collect();
    ms.sort_by(f64::total_cmp);
    println!("{n} throws, {:.1} plans each, {:.0} ms in the middle, {:.0} ms at worst", each(|t| t.tries), ms[n / 2], ms[n - 1]);
    println!("filled {:.3}%, strays {:.3} a throw", 100.0 * sum(|t| t.filled) as f64 / sum(|t| t.spots) as f64, each(|t| t.stray));
    println!("a throw: {:.0} hop, {:.1} crash, {:.1} come in alone, {:.0} leave, {:.2} stay", each(|t| t.kinds[0]), each(|t| t.kinds[2]), each(|t| t.kinds[1]), each(|t| t.kinds[3]), each(|t| t.kinds[4]));
    println!("off recording {}, more than 5% inside another {}, in the ball {}, appeared in view {}, repainted {}, wrong side up {}, deepest {:.3}", sum(|t| t.off_recording), sum(|t| t.too_deep), sum(|t| t.in_ball), sum(|t| t.popped_in), sum(|t| t.repainted), sum(|t| t.wrong_side), r.iter().map(|t| t.deepest).fold(0.0, f32::max));
    let mut missing = std::collections::BTreeMap::<&str, (usize, usize)>::new();
    for (name, n) in r.iter().flat_map(|t| &t.short) {
        let m = missing.entry(name).or_default();
        *m = (m.0 + 1, m.1 + n);
    }
    let mut missing: Vec<_> = missing.into_iter().collect();
    missing.sort_by_key(|m| std::cmp::Reverse(m.1.1));
    println!("complete {:.1}% of throws; most often short (throws, places): {:?}", 100.0 * (1.0 - sum(|t| t.short.len()) as f64 / n as f64), &missing[..missing.len().min(8)]);
}
