import { Vector3 } from 'three';

function createTrackSampler(track) {
    const points = track.points.map(point => new Vector3(...point));
    const distances = [0];
    for (let index = 1; index < points.length; index++) {
        distances.push(distances[index - 1] + points[index].distanceTo(points[index - 1]));
    }
    const last = distances.length - 1;
    return (distance, out) => {
        const clamped = Math.min(Math.max(distance, 0), distances[last]);
        let index = 1;
        while (index < last && distances[index] < clamped) index++;
        const length = distances[index] - distances[index - 1];
        return out.lerpVectors(points[index - 1], points[index], length ? (clamped - distances[index - 1]) / length : 0);
    };
}

const ease = t => t * t * (3 - 2 * t);

function sampleTrip(trip, elapsed) {
    const stopEnd = trip.approach + trip.dwell;
    const direction = trip.start < trip.end ? 1 : -1;
    if (elapsed < trip.approach) {
        return { distance: trip.start + (trip.stop - trip.start) * ease(elapsed / trip.approach), direction };
    }
    if (elapsed < stopEnd) return { distance: trip.stop, direction };
    if (elapsed < stopEnd + trip.departure) {
        return { distance: trip.stop + (trip.end - trip.stop) * ease((elapsed - stopEnd) / trip.departure), direction };
    }
    return { distance: trip.end, direction };
}

export function createRailSchedule(routes) {
    const { tracks, dwellSeconds, fiveTrackLoop } = routes;
    const trackById = new Map(tracks.map(track => [track.id, track]));
    if (!fiveTrackLoop.services.length) throw new Error('股道 JSON 缺少运行班次');
    const services = fiveTrackLoop.services.map(service => {
        const track = trackById.get(service.trackId);
        if (!track || track.points.length < 2) throw new Error(`缺少股道路线：${service.trackId}`);
        const trip = {
            start: track.start, stop: track.stop, end: track.end,
            approach: track.approachSeconds, dwell: dwellSeconds, departure: track.departureSeconds,
        };
        const eastbound = { ...trip, start: service.westEnd, end: trip.start, approach: service.westSeconds, departure: trip.approach };
        const westbound = { ...trip, end: service.westEnd, departure: service.westSeconds };
        const period = eastbound.approach + dwellSeconds + eastbound.departure + fiveTrackLoop.turnaroundSeconds;
        return { service, sample: createTrackSampler(track), period, eastbound, westbound };
    });
    return {
        count: services.length,
        at(seconds) {
            return services.map(({ service, sample, period, eastbound, westbound }) => {
                const shifted = seconds + service.offsetSeconds;
                const reverse = Math.floor(shifted / period) % 2 === 1;
                return { ...sampleTrip(service.fromWest !== reverse ? eastbound : westbound, shifted % period), sample };
            });
        }
    };
}
