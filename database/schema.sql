CREATE TABLE people (
    person_id SERIAL PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    qr_token VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    person_type VARCHAR(255) NOT NULL,
    date_of_birth DATE, 
    phone_number VARCHAR(50),
    emergency_contact_name VARCHAR(255),
    emergency_contact_phone VARCHAR(50),
    health_concerns TEXT,
    member_id INTEGER UNIQUE,
    address VARCHAR(500),
    gender VARCHAR(50),
    permission_slip VARCHAR(255)
);

CREATE TABLE users (
    user_id SERIAL PRIMARY KEY,
    username VARCHAR(500) UNIQUE NOT NULL,
    email VARCHAR(500) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'Staff',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE events (
    event_id SERIAL PRIMARY KEY,
    location_place VARCHAR(255) NOT NULL,
    event_name VARCHAR(255) NOT NULL,
    event_date date NOT NULL,
    start_time TIME,
    end_time TIME,
    event_status VARCHAR(50),
    target_audience VARCHAR(50),
    service_type TEXT[],
    details TEXT,
    UNIQUE(event_name, event_date)
);

CREATE TABLE attendance (
    attendance_id SERIAL PRIMARY KEY,
    person_id INTEGER REFERENCES people(person_id),
    event_id INTEGER REFERENCES events(event_id),
    check_in_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(person_id, event_id)
);

CREATE TABLE permission_slips (
    permission_slip_id SERIAL PRIMARY KEY,
    person_id INTEGER REFERENCES people(person_id),
    event_id INTEGER REFERENCES events(event_id),
    file_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(255) NOT NULL,
    upload_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    permission_status VARCHAR(255) DEFAULT 'Pending',
    reviewed_by INTEGER REFERENCES users(user_id),
    reviewed_at TIMESTAMP,
    notes TEXT,
    UNIQUE(person_id, event_id)
);

CREATE TABLE documents (
    document_id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    category VARCHAR(100) NOT NULL,
    event_id INTEGER REFERENCES events(event_id),
    person_id INTEGER REFERENCES people(person_id),
    uploaded_by INTEGER REFERENCES users(user_id),
    file_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(255) NOT NULL,
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    description TEXT
);