// Match only the local and country-prefixed formats accepted by the checkout.
// Keep the exact submitted name. Incomplete legacy contacts stay per order.
const contacts = `WITH compact AS (
  SELECT ref, name, phone, created, replace(replace(trim(phone),' ',''),'-','') AS digits
  FROM orders
), candidates AS (
  SELECT *, CASE
    WHEN length(digits)=9 THEN digits
    WHEN length(digits)=12 AND substr(digits,1,3)='258' THEN substr(digits,4)
    WHEN length(digits)=13 AND substr(digits,1,4)='+258' THEN substr(digits,5)
  END AS local FROM compact
), contacts AS (
  SELECT *, CASE WHEN local NOT GLOB '*[^0-9]*' THEN local END AS number FROM candidates
), shared AS (
  SELECT number FROM contacts WHERE number IS NOT NULL
  GROUP BY number HAVING count(DISTINCT name)>1
)`;

export function listCustomerContacts(db) {
  return db.prepare(contacts + `, ranked AS (
    SELECT c.*, count(*) OVER contact AS count,
      row_number() OVER (contact ORDER BY created DESC,ref DESC) AS position
    FROM contacts c WINDOW contact AS (
      PARTITION BY number,name,CASE WHEN number IS NULL OR trim(name)='' THEN ref END
    )
  ) SELECT ref,name,phone,count,number IS NULL OR trim(name)='' AS incomplete,
      shared.number IS NOT NULL AS ambiguous
    FROM ranked LEFT JOIN shared USING(number) WHERE position=1
    ORDER BY created DESC,ref DESC`).all();
}

export function customerHistory(db, ref) {
  return db.prepare(contacts + `, anchor AS (SELECT * FROM contacts WHERE ref=?)
    SELECT c.ref,c.name,c.phone,c.created,l.title,o.qty,o.total,o.state,
      a.number IS NULL OR trim(a.name)='' AS incomplete,
      shared.number IS NOT NULL AS ambiguous,
      datetime(c.created,'+2 hours') AS localTime
    FROM anchor a JOIN contacts c ON
      c.ref=a.ref OR (c.number=a.number AND trim(a.name)<>'' AND c.name=a.name)
    JOIN orders o ON o.ref=c.ref JOIN links l ON l.slug=o.slug
    LEFT JOIN shared ON shared.number=a.number
    ORDER BY c.created DESC,c.ref DESC`).all(ref);
}
