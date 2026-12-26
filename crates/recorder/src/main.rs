use flate2::{Compression, write::GzEncoder};
use std::io::Write;

fn main() -> std::io::Result<()> {
    let n: Vec<usize> = std::env::args().skip(1).map(|a| a.parse().expect("a number")).collect();
    let [short, long, pairs] = n.try_into().unwrap_or([3000, 500, 400]);
    let start = std::time::Instant::now();
    let lib = recorder::library(short, long, pairs, 1);
    let packed = lib.pack();
    let mut gz = GzEncoder::new(Vec::new(), Compression::best());
    gz.write_all(&packed)?;
    let file = gz.finish()?;
    std::fs::write("web/public/hops.pack", &file)?;
    println!("{short} short, {long} long, {pairs} pairs in {:.1?}: {:.1} MB, {:.2} MB packed", start.elapsed(), packed.len() as f32 / 1e6, file.len() as f32 / 1e6);
    Ok(())
}
