#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 raffe1234
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Offline asset preparation; requires NumPy and Pillow (not at runtime)."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 1024
REGIONS = {'atlantic': 0, 'americas': -90, 'asia-pacific': 120}
DAY_URL = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography/december/world.topo.200412.3x5400x2700.jpg'
NIGHT_URL = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144897/BlackMarble_2016_01deg_gray.jpg'
CLOUD_URL = 'https://upload.wikimedia.org/wikipedia/commons/e/ed/Solarsystemscope_texture_2k_earth_clouds.jpg'


def inverse(x, y):
    """Invert web/map.js globeProjection in normalized coordinates.

    At the tiny folded polar seam use the equatorward branch. Outside the
    footprint extend edge samples; the renderer clips to globeSilhouette.
    """
    ax = np.minimum(np.abs(x), 1.)
    ay = np.abs(y)
    a = ax * ax
    q = (-.085 * a + np.sqrt((.085 * a)**2 + .68 * a)) / 2
    hi = np.minimum(.96, np.sqrt(np.maximum(0, 1 - np.maximum(a, q))))
    lo = np.zeros_like(hi)
    for _ in range(24):
        h = (lo + hi) / 2
        v = h * (1 - .085 * a / np.maximum(1 - h*h, 1e-8))
        lo, hi = np.where(v < ay, h, lo), np.where(v < ay, hi, h)
    h = (lo + hi) / 2
    u = np.clip(ax / np.sqrt(np.maximum(1 - h*h, 1e-8)), 0, 1)
    lonlo, lonhi = np.zeros_like(u), np.ones_like(u)
    latlo, lathi = np.zeros_like(h), np.ones_like(h)
    for _ in range(23):
        t = (lonlo + lonhi) / 2
        v = (latlo + lathi) / 2
        small = .55*t + .45*np.sin(t*np.pi/2) < u
        below = .96*(.8*v + .2*v**3) < h
        lonlo, lonhi = np.where(small, t, lonlo), np.where(small, lonhi, t)
        latlo, lathi = np.where(below, v, latlo), np.where(below, lathi, v)
    return np.sign(x)*(lonlo+lonhi)/2, np.sign(y)*(latlo+lathi)/2


def verify_projection():
    # Round-trip all non-folded interior points. The existing map has a
    # narrow polar fold; the intentional equatorward choice is documented.
    lon, lat = np.meshgrid(np.linspace(-.98, .98, 101), np.linspace(-.95, .95, 101))
    h = .96*(.8*lat + .2*lat**3)
    u = .55*lon + .45*np.sin(lon*np.pi/2)
    x, y = np.sqrt(1-h*h)*u, h*(1-.085*u*u)
    got_lon, got_lat = inverse(x, y)
    if np.max(np.abs(got_lon-lon)) > 1e-5 or np.max(np.abs(got_lat-lat)) > 1e-5:
        raise ValueError('Sentinel projection round-trip failed')


def sample(src, lon, lat):
    """Bilinear global equirectangular sampling with a wrapped longitude."""
    height, width = src.shape[:2]
    x = ((lon + 1)/2 * width - .5) % width
    y = np.clip((1 - lat)/2 * height - .5, 0, height-1)
    ix, iy = x.astype(int), y.astype(int)
    fx, fy = (x-ix)[..., None], (y-iy)[..., None]
    jx, jy = (ix+1)%width, np.minimum(iy+1, height-1)
    return (src[iy, ix]*(1-fx)+src[iy, jx]*fx)*(1-fy)+(src[jy, ix]*(1-fx)+src[jy, jx]*fx)*fy


def load(path, size, mode):
    with Image.open(path) as im:
        if im.size != size or im.format != 'JPEG':
            raise ValueError(f'{path}: expected JPEG {size}, got {im.format} {im.size}')
        return np.asarray(im.convert(mode), dtype=np.float32)/255


def save_rgba(path, color, alpha):
    rgb = np.broadcast_to(np.array(color, dtype=np.float32), alpha.shape+(3,))
    rgba = np.concatenate((rgb, alpha[..., None]), axis=2)
    Image.fromarray(np.uint8(np.clip(rgba, 0, 1)*255+.5)).save(path, 'WEBP', quality=85, method=5)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('day', type=Path)
    parser.add_argument('night', type=Path)
    parser.add_argument('cloud', type=Path)
    parser.add_argument('--output', type=Path, default=Path('web/satellite'))
    args = parser.parse_args()
    verify_projection()
    day = load(args.day, (5400, 2700), 'RGB')
    night = load(args.night, (3600, 1800), 'L')[..., None]
    mist = load(args.cloud, (2048, 1024), 'L')[..., None]
    axis = ((np.arange(SIZE, dtype=np.float32)+.5)/SIZE*500-250)/213
    x, y = np.meshgrid(axis, -axis)
    lon, lat = inverse(x, y)
    args.output.mkdir(parents=True, exist_ok=True)
    for region, center in REGIONS.items():
        lons = (lon+center/180+1)%2-1
        surface = sample(day, lons, lat)
        # Cool cinematic color grade, preserving real geographic variation.
        lum = surface @ np.array([.2126, .7152, .0722], dtype=np.float32)
        rgb = surface**.8*.69 + lum[..., None]*np.array([.05, .13, .22]) + np.array([.018, .050, .105])
        Image.fromarray(np.uint8(np.clip(rgb, 0, 1)*255+.5)).save(args.output/f'{region}-day.webp', 'WEBP', quality=87, method=5)
        light = sample(night, lons, lat)[..., 0]
        alpha = np.clip((light-.025)*1.6, 0, 1)**.70
        save_rgba(args.output/f'{region}-night.webp', [1., .73, .36], alpha)
        alpha = np.clip((sample(mist, lons, lat)[..., 0]-.06)/.94, 0, 1)**1.25
        save_rgba(args.output/f'{region}-cloud.webp', [.83, .91, 1.], alpha)
    manifest = {'sources': {DAY_URL: hashlib.sha256(args.day.read_bytes()).hexdigest(), NIGHT_URL: hashlib.sha256(args.night.read_bytes()).hexdigest(), CLOUD_URL: hashlib.sha256(args.cloud.read_bytes()).hexdigest()}, 'files': {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(args.output.glob('*.webp'))}, 'size': SIZE, 'clouds': 'Solar System Scope, CC BY 4.0; reprojected and recolored; decorative, not current weather'}
    (args.output/'manifest.json').write_text(json.dumps(manifest, indent=2)+'\n')
    print('Generated nine local Earth layers:', sum(p.stat().st_size for p in args.output.glob('*.webp')), 'bytes')


if __name__ == '__main__':
    main()
