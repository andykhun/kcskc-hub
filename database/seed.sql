INSERT INTO users (
    username,
    email,
    password_hash
)

VALUES (
    'admin',
    'admin@test.com',
    'temporary_hash'
)

ON CONFLICT (username) DO NOTHING;

INSERT INTO people (
    first_name,
    last_name,
    qr_token,
    email,
    person_type
)
VALUES (
    'Andy',
    'Khun',
    'QR01',
    'andykhun09@gmail.com',
    'employee'
)

ON CONFLICT (qr_token) DO NOTHING;

INSERT INTO people (
    first_name,
    last_name,
    qr_token,
    email,
    person_type
)
VALUES (
    'John',
    'Pork',
    'QR02',
    'hussvalley@fairs.boi',
    'employee'
)

ON CONFLICT (qr_token) DO NOTHING;

INSERT INTO events(
    location_place,
    event_name,
    event_date,
    start_time,
    end_time,
    event_status
)
VALUES(
    'Steve Cox Memorial Field',
    'Soccer',
    '07/17/2026',
    '10:00',
    '1:00',
    'Completed'
)

ON CONFLICT (event_name, event_date) DO NOTHING;

INSERT INTO attendance (
    person_id,
    event_id
)

VALUES(
    (SELECT person_id FROM people WHERE qr_token = 'QR01'),
    (SELECT event_id FROM events WHERE event_name = 'Soccer')
)

ON CONFLICT (person_id, event_id) DO NOTHING;

INSERT INTO attendance (
    person_id,
    event_id
)

VALUES(
    (SELECT person_id FROM people WHERE qr_token = 'QR02'),
    (SELECT event_id FROM events WHERE event_name = 'Soccer')
)

ON CONFLICT (person_id, event_id) DO NOTHING;

INSERT INTO permission_slips (
    person_id,
    event_id,
    file_name,
    file_path
)
VALUES (
    1,
    1,
    'andy_soccer_permission.pdf',
    '/uploads/andy_soccer_permission.pdf'
)




