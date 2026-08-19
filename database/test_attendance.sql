SELECT
    people.first_name,
    people.last_name,
    e.event_name,
    e.location_place,
    attendance.check_in_time
FROM attendance attendance
JOIN people people
ON attendance.person_id = people.person_id
JOIN events e
ON attendance.event_id = e.event_id