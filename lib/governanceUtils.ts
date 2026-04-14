import { db } from './firebase';
import { collection, query, where, getDocs, doc, updateDoc, arrayUnion, arrayRemove, getDoc, deleteDoc } from 'firebase/firestore';

/**
 * Checks if a citizen already holds an active or pending leadership position 
 * in any governance branch.
 */
export async function checkLeadershipStatus(userId: string) {
    const branches = [
        { collectionName: 'executive_cabinet', label: 'the Executive Branch' },
        { collectionName: 'legislature_reps', label: 'the Legislature' },
        { collectionName: 'judiciary_judges', label: 'the Judiciary' }
    ];

    for (const branch of branches) {
        const q = query(
            collection(db, branch.collectionName), 
            where('userId', '==', userId)
        );
        
        const snap = await getDocs(q);
        
        // We look for any record that isn't 'denied' or 'archived'
        const existingRole = snap.docs.find(d => {
            const status = d.data().status;
            // If status is undefined, it's considered active (legacy/implicit)
            return !status || status === 'active' || status === 'pending';
        });

        if (existingRole) {
            const data = existingRole.data();
            return {
                isLeader: true,
                branch: branch.label,
                role: data.role || 'Member/Sage',
                status: data.status || 'active',
                rank: data.rank // Assuming rank is stored in the leadership document too
            };
        }
    }

    return { isLeader: false };
}

/**
 * Retrieves all leaders with a rank lower than the current rank but higher than citizen.
 * Used for delegation/assignment.
 */
export async function getSubLeaders(currentRank: number) {
    const q = query(
        collection(db, 'users'),
        where('rank', '>', currentRank),
        where('rank', '<', 8)
    );
    
    const snap = await getDocs(q);
    return snap.docs.map(d => ({
        id: d.id,
        ...d.data()
    }));
}

/**
 * Updates the status or assignment of a governance ticket.
 */
export async function updateTicketStatus(ticketId: string, status: string, assignedToId?: string, assignedToName?: string, assignedById?: string) {
    const ref = doc(db, 'governance_tickets', ticketId);
    const updates: any = { status };
    if (assignedToId) {
        updates.assignedTo = assignedToId;
        updates.assignedToName = assignedToName;
        updates.assignedBy = assignedById;
        updates.assignedAt = Date.now();
    }
    await updateDoc(ref, updates);
}

/**
 * Toggles a user's ID in the 'followers' array of a ticket.
 */
export async function toggleFollowTicket(ticketId: string, userId: string) {
    const ref = doc(db, 'governance_tickets', ticketId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    
    const data = snap.data();
    const followers = data.followers || [];
    const isFollowing = followers.includes(userId);
    
    await updateDoc(ref, {
        followers: isFollowing ? arrayRemove(userId) : arrayUnion(userId)
    });
    return !isFollowing;
}

/**
 * Adds a role application to the 'applicants' array.
 */
export async function applyForRoleInTicket(ticketId: string, userId: string, username: string, roleName: string) {
    const ref = doc(db, 'governance_tickets', ticketId);
    await updateDoc(ref, {
        applicants: arrayUnion({
            userId,
            username,
            roleRequested: roleName,
            timestamp: Date.now()
        })
    });
}

/**
 * Deletes a governance ticket from Firestore.
 */
export async function deleteTicket(ticketId: string) {
    const ref = doc(db, 'governance_tickets', ticketId);
    await deleteDoc(ref);
}

