import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const ACTIVE_JOBS_API_KEY = process.env.ACTIVE_JOBS_DB_2_API_KEY;
const API_HOST = 'active-jobs-db.p.rapidapi.com';

async function testApi() {
  const queryParams = new URLSearchParams({
      time_frame: '24h',
      limit: '5',
      offset: '0',
      ai_work_arrangement: 'remote'
  });

  const url = `https://${API_HOST}/active-ats?${queryParams.toString()}`;
  console.log(`Fetching: ${url}`);
  
  const response = await fetch(url, {
      headers: {
          'x-rapidapi-key': ACTIVE_JOBS_API_KEY || '',
          'x-rapidapi-host': API_HOST,
      },
  });
  
  if (!response.ok) {
      console.log('Error', response.status, await response.text());
  } else {
      const data = await response.json();
      console.log(`Got ${data.length} jobs.`);
      if (data.length > 0) {
        console.log(data.map((j: any) => ({ title: j.title, location: j.location_derived, work_arrangement: j.ai_work_arrangement })));
      }
  }
}

testApi();
